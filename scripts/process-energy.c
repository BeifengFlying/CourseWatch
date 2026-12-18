// One sample of the launching benchmark process only. No system-wide polling.
#include <libproc.h>
#include <stdio.h>
#include <sys/resource.h>
#include <unistd.h>

int main(void) {
    struct rusage_info_v6 info = {0};
    if (proc_pid_rusage(getppid(), RUSAGE_INFO_V6, (rusage_info_t *)&info) != 0) {
        perror("proc_pid_rusage");
        return 1;
    }
    printf("%llu\n", (unsigned long long)info.ri_energy_nj);
    return 0;
}
