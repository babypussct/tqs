/* Read only the registered task. Sample its lifetime peak separately from tree RSS. */
#include <mach/mach.h>
#include <mach/task_info.h>
#include <stdint.h>

int high_water(int pid, uint64_t *rss, uint64_t *peak) {
    mach_port_t task = MACH_PORT_NULL;
    if (pid <= 0 || task_name_for_pid(mach_task_self(), pid, &task) != KERN_SUCCESS) return 1;
    mach_task_basic_info_data_t info = {0};
    mach_msg_type_number_t count = MACH_TASK_BASIC_INFO_COUNT;
    kern_return_t result = task_info(task, MACH_TASK_BASIC_INFO, (task_info_t)&info, &count);
    mach_port_deallocate(mach_task_self(), task);
    if (result != KERN_SUCCESS || count != MACH_TASK_BASIC_INFO_COUNT ||
        !info.resident_size || info.resident_size_max < info.resident_size) return 2;
    *rss = info.resident_size;
    *peak = info.resident_size_max;
    return 0;
}
