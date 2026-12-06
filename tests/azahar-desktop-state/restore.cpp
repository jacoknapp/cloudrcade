#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <sys/stat.h>
#include <vector>
#include "libretro.h"

namespace {

unsigned video_frames;

bool Environment(unsigned command, void* data) {
    switch (command) {
    case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY:
    case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY:
        *static_cast<const char**>(data) = "/profile";
        return true;
    case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT:
    case RETRO_ENVIRONMENT_SET_SERIALIZATION_QUIRKS:
        return true;
    case RETRO_ENVIRONMENT_GET_VARIABLE: {
        auto& option = *static_cast<retro_variable*>(data);
        if (!std::strcmp(option.key, "citra_graphics_api") ||
            !std::strcmp(option.key, "citra_renderer")) {
            option.value = "Software";
            return true;
        }
        if (!std::strcmp(option.key, "citra_use_hw_renderer")) {
            option.value = "disabled";
            return true;
        }
        return false;
    }
    default:
        return false;
    }
}

void Video(const void* pixels, unsigned width, unsigned height, size_t) {
    if (pixels && width && height) {
        ++video_frames;
    }
}

size_t Audio(const int16_t*, size_t frames) {
    return frames;
}

void Poll() {}

int16_t Input(unsigned, unsigned, unsigned, unsigned) {
    return 0;
}

} // namespace

int main() {
    static_assert(sizeof(size_t) == 8 && sizeof(long) == 8 && sizeof(void*) == 8);
    mkdir("/profile", 0700);
    retro_set_environment(Environment);
    retro_set_video_refresh(Video);
    retro_set_audio_sample_batch(Audio);
    retro_set_input_poll(Poll);
    retro_set_input_state(Input);
    std::puts("Initializing the Azahar fixture");
    retro_init();
    retro_game_info game{};
    game.path = "/fixture.3dsx";
    if (!retro_load_game(&game)) {
        std::fputs("Could not boot the homebrew fixture\n", stderr);
        return 1;
    }
    std::puts("Booted the 3DSX fixture");
    for (int frame = 0; frame < 5; ++frame) {
        retro_run();
    }
    std::ifstream file("/native.cst", std::ios::binary);
    std::vector<char> state((std::istreambuf_iterator<char>(file)), {});
    std::puts("Restoring the desktop CST");
    if (state.size() <= 256 || !retro_unserialize(state.data(), state.size())) {
        std::fputs("The restored core refused the official desktop state\n", stderr);
        return 2;
    }
    const unsigned before = video_frames;
    for (int frame = 0; frame < 5; ++frame) {
        retro_run();
    }
    if (video_frames <= before) {
        return 3;
    }
    std::printf("Official desktop CST restored into WebAssembly and presented %u further frames\n",
                video_frames - before);
    retro_unload_game();
    retro_deinit();
    return 0;
}
