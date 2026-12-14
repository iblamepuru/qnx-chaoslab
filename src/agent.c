#define _POSIX_C_SOURCE 200809L
#ifdef __QNXNTO__
#define _QNX_SOURCE
#include <sys/neutrino.h>
#include <sys/utsname.h>
#endif
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <errno.h>
#include <poll.h>
#include <pthread.h>

extern uint32_t chaos_required(void);

extern uint32_t chaos_step(uint32_t, int32_t, int32_t, uint64_t, uint64_t);

static void check(int failed, const char *name) {
    if (failed) { perror(name); exit(1); }
}

#ifdef __QNXNTO__
extern int chaos_emit(int, int, int);
static int chid, coid;
static void setup(void) {
    struct utsname os;
    check(uname(&os) < 0, "uname");
    if (strncmp(os.release, "8.0", 3)) {
        fprintf(stderr, "Expected QNX 8.0, got %s\n", os.release);
        exit(1);
    }
    chid = ChannelCreate(_NTO_CHF_PRIVATE);
    check(chid < 0, "ChannelCreate");
    coid = ConnectAttach(0, 0, chid, _NTO_SIDE_CHANNEL, 0);
    check(coid < 0, "ConnectAttach");
    printf("QNX,%s,pulse\n", os.release);
}
static int exchange(int seq) {
    struct _pulse p;
    check(chaos_emit(coid, _PULSE_CODE_MINAVAIL, seq) < 0, "MsgSendPulse");
    check(MsgReceivePulse(chid, &p, sizeof p, NULL) < 0, "MsgReceivePulse");
    return p.code == _PULSE_CODE_MINAVAIL ? p.value.sival_int : -1;
}
static void teardown(void) {
    ConnectDetach(coid);
    ChannelDestroy(chid);
}
#else
static int channel[2];
static void setup(void) {
    check(pipe(channel) < 0, "pipe");
    puts("Linux,host,pipe");
}
static int exchange(int seq) {
    int received;
    check(write(channel[1], &seq, sizeof seq) != sizeof seq, "write");
    check(read(channel[0], &received, sizeof received) != sizeof received, "read");
    return received;
}
static void teardown(void) {
    close(channel[0]);
    close(channel[1]);
}
#endif

static uint64_t now_us(void) {
    struct timespec ts;
    check(clock_gettime(CLOCK_MONOTONIC, &ts) < 0, "clock_gettime");
    return (uint64_t)ts.tv_sec * 1000000 + ts.tv_nsec / 1000;
}

static void until(uint64_t us) {
    struct timespec ts = { (time_t)(us / 1000000), (long)(us % 1000000) * 1000 };
    int err;
    do {
        err = clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &ts, NULL);
    } while (err == EINTR);
    if (err) { errno = err; check(1, "clock_nanosleep"); }
}

// Bounded CPU contention. This worker never accesses the sensor channel.
struct window { uint64_t begin, end; };
static void *background(void *arg) {
    struct window *w = arg;
    until(w->begin);
    while (now_us() < w->end) {
        for (volatile int j = 0; j < 2048; ++j) {}
    }
    return NULL;
}

// A short, self-resetting disconnect. No external process or output pin is touched.
static int disconnected(int i, int duration) {
    static int restore = -20;
    struct pollfd fd = {STDIN_FILENO, POLLIN, 0};
    if (poll(&fd, 1, 0) > 0 && (fd.revents & POLLIN)) {
        char key = 0;
        if (read(STDIN_FILENO, &key, 1) == 1) {
            if (key == 'D' && i >= restore + 10 && i < 285)
                restore = i + duration < 290 ? i + duration : 290;
            if (key == 'R' && restore > i) restore = i;
        }
    }
    return i < restore;
}

int main(int argc, char **argv) {
    if (argc != 4 || (strcmp(argv[1],"baseline") && strcmp(argv[1],"delay") &&
        strcmp(argv[1],"drop") && strcmp(argv[1],"stale") &&
        strcmp(argv[1],"load") && strcmp(argv[1],"live")) ||
        (strcmp(argv[2],"1") && strcmp(argv[2],"2") && strcmp(argv[2],"3")) ||
        (strcmp(argv[3],"10") && strcmp(argv[3],"20") && strcmp(argv[3],"40"))) {
        fprintf(stderr,"usage: agent baseline|delay|drop|stale|load|live 1|2|3 10|20|40\n");
        return 2;
    }
    int duration = 20 * atoi(argv[2]);
    int live = !strcmp(argv[1],"live"), load = !strcmp(argv[1],"load");
    uint64_t budget = atoi(argv[3]) * 1000;
    uint32_t state = chaos_required();
    setvbuf(stdout, NULL, _IOLBF, 0);
    setup();
    printf("v2,%u,%ld\n", state, (long)getpid());
    uint64_t start = now_us() + 10000;
    struct window w = {start + 2500000, start + (50 + duration) * 50000ULL};
    pthread_t worker;
    if (load) check(pthread_create(&worker, NULL, background, &w) != 0, "worker");
    for (int i = 0; i < (live ? 300 : 180); ++i) {
        uint64_t release = start + 50000ULL * i;
        until(release);
        int fault = live ? disconnected(i, duration) :
            (i >= 50 && i < 50 + duration && strcmp(argv[1], "baseline"));
        int lost = fault && (live || !strcmp(argv[1], "drop"));
        int seq = fault && !strcmp(argv[1], "stale") ? 49 : i;
        uint64_t work = fault && !strcmp(argv[1], "delay") ? 35000 : 2000 + (i*7919)%4000;
        until(now_us() + work);
        int received = lost ? -1 : exchange(seq);
        uint64_t elapsed = now_us() - release;
        state = chaos_step(state, i, received, elapsed, budget);
        uint64_t decision = now_us() - release;
        printf("%d,%d,%llu,%u,%d,%llu\n", i, received, (unsigned long long)elapsed,
               state, !!fault, (unsigned long long)decision);
    }
    if (load) pthread_join(worker, NULL);
    teardown();
    return 0;
}
