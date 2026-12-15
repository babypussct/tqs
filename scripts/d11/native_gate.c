/* Keep the measured child behind registration without starting a Python VM. */
#include <unistd.h>

int main(int argc, char **argv) {
    char release = 0;
    static const char ready[] = "launcher-ready\n";
    if (argc != 4 || write(1, ready, sizeof ready - 1) != sizeof ready - 1 ||
        read(0, &release, 1) != 1 || release != 'G') return 73;
    execv(argv[1], argv + 1);
    return 74;
}
