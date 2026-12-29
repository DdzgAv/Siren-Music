// 只枚举本次独立 Chrome 的子树，逐次汇总物理占用，再取峰值。
#include <libproc.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <time.h>

static unsigned count;
static uint64_t measure(int pid, int depth) {
  struct rusage_info_v2 info = {0};
  if (proc_pid_rusage(pid, RUSAGE_INFO_V2, (rusage_info_t *)&info)) return 0;
  count++;
  uint64_t bytes = info.ri_phys_footprint;
  int children[128] = {0};
  int n = proc_listchildpids(pid, children, sizeof(children));
  if (depth > 12 || n >= 128) exit(2);
  for (int i = 0; i < n; ++i)
    if (children[i] > 0) bytes += measure(children[i], depth + 1);
  return bytes;
}

int main(int argc, char **argv) {
  if (argc != 2 || atoi(argv[1]) <= 1) return 1;
  if (fcntl(0, F_SETFL, O_NONBLOCK) < 0) return 4;
  char stop;
  do {
    count = 0;
    uint64_t bytes = measure(atoi(argv[1]), 0);
    if (!bytes) return 3;
    printf("%llu %llu %u\n", clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW), bytes, count);
    fflush(stdout);
    usleep(3000);
  } while (read(0, &stop, 1) < 0 && errno == EAGAIN);
  return 0;
}
