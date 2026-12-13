#pragma once

#include <QString>

// Platform backend. The mixer owns one multitimbral instrument.
class InternalSynth {
public:
    virtual ~InternalSynth() = default;
    virtual void send(int status, int data1, int data2) = 0;
    virtual void volume(float gain) = 0;
    static InternalSynth *open(const QString &bank, QString &error);
};
