#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#include "internalsynth.h"
#include <memory>

namespace {
class AppleSynth final : public InternalSynth {
public:
    AVAudioEngine *engine = [[AVAudioEngine alloc] init];
    AVAudioUnitMIDIInstrument *instrument = nil;

    ~AppleSynth() override {
        [engine stop];
        [instrument release];
        [engine release];
    }

    void send(int status, int data1, int data2) override {
        [instrument sendMIDIEvent:status data1:data1 data2:data2];
    }

    void volume(float gain) override {
        engine.mainMixerNode.outputVolume = gain;
    }
};
}

InternalSynth *InternalSynth::open(const QString &bank, QString &error) {
    @autoreleasepool {
        std::unique_ptr<AppleSynth> synth(new AppleSynth);
        AudioComponentDescription desc = {kAudioUnitType_MusicDevice,
            kAudioUnitSubType_DLSSynth, kAudioUnitManufacturer_Apple, 0, 0};
        if (!AudioComponentFindNext(nullptr, &desc) ||
            !(synth->instrument = [[AVAudioUnitMIDIInstrument alloc] initWithAudioComponentDescription:desc])) {
            error = QStringLiteral("Apple DLSMusicDevice is unavailable");
            return nullptr;
        }
        [synth->engine attachNode:synth->instrument];
        if (!bank.isEmpty()) {
            NSURL *url = [NSURL fileURLWithPath:bank.toNSString()];
            OSStatus result = AudioUnitSetProperty(synth->instrument.audioUnit,
                kMusicDeviceProperty_SoundBankURL, kAudioUnitScope_Global, 0, &url, sizeof(url));
            if (result) {
                error = QStringLiteral("Cannot load sound bank (%1)").arg(result);
                return nullptr;
            }
        }
        [synth->engine connect:synth->instrument to:synth->engine.mainMixerNode format:nil];
        NSError *failure = nil;
        if (![synth->engine startAndReturnError:&failure]) {
            error = QString::fromNSString(failure.localizedDescription);
            return nullptr;
        }
        return synth.release();
    }
}
