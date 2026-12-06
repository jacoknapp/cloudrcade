#include <boost/archive/binary_iarchive.hpp>
#include <boost/serialization/vector.hpp>
#include <boost/serialization/version.hpp>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <fstream>
#include <vector>

// These are the first three fields of the Azahar 2127.1 System archive.
// The probe stops before the real loader would rebuild the emulated machine.
struct BootParameters {
    std::uint32_t cpu_count{};
    std::vector<std::uint64_t> lle_modules;
    std::uint8_t memory_mode{};

    template<class Archive>
    void serialize(Archive& archive, unsigned) {
        archive & cpu_count & lle_modules & memory_mode;
    }
};
BOOST_CLASS_VERSION(BootParameters, 1)

int main() {
    static_assert(sizeof(std::size_t) == 8 && sizeof(long) == 8 && sizeof(void*) == 8);
    std::ifstream input("/desktop-prefix.bin", std::ios::binary);
    boost::archive::binary_iarchive archive(input);
    BootParameters boot;
    archive >> boot;
    if ((boot.cpu_count != 2 && boot.cpu_count != 4) || !boot.lle_modules.empty()) {
        return 2;
    }
    std::printf("Desktop archive decoded by WebAssembly (%u guest cores, memory mode %u).\n",
                boot.cpu_count, boot.memory_mode);
    return 0;
}
