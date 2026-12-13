#pragma once

#include "internalsynth.h"
#include <QWidget>
#include <memory>

class QComboBox;
class QSlider;
class QPushButton;
class QLabel;
class QAbstractButton;

class AudioPreview : public QWidget {
public:
    explicit AudioPreview(QWidget *parent);
    static AudioPreview *instance();
    void bindSpeaker(QAbstractButton *button);
    bool external() const;
    void send(int status, int a, int b, int duration = 0);
    void panic();
    QString mix() const;
    void restore(const QString &settings);
private:
    struct Channel {
        QComboBox *voice;
        QSlider *gain, *pan;
        QPushButton *mute, *solo, *activity;
        int program = 0, level = 127, balance = 64;
        unsigned notes[128] = {};
        unsigned flash = 0;
        bool silent = false;
    } channels[16];
    QComboBox *route, *banks;
    QSlider *master, *reverb, *chorus;
    QLabel *error;
    std::unique_ptr<InternalSynth> synth;
    bool restoring = false;
    void configure();
    void updateChannel(int ch);
    void silence(int ch);
    void apply();
};
