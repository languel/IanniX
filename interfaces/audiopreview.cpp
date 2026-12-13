#include "audiopreview.h"
#include <QtWidgets>

namespace {
QPointer<AudioPreview> preview;
enum Route { External, Internal, Both };

const char *voices =
    "Grand Piano|Bright Piano|Electric Grand|Honky-tonk|Electric Piano 1|Electric Piano 2|Harpsichord|Clavinet|"
    "Celesta|Glockenspiel|Music Box|Vibraphone|Marimba|Xylophone|Tubular Bells|Dulcimer|"
    "Drawbar Organ|Percussive Organ|Rock Organ|Church Organ|Reed Organ|Accordion|Harmonica|Tango Accordion|"
    "Nylon Guitar|Steel Guitar|Jazz Guitar|Clean Guitar|Muted Guitar|Overdrive Guitar|Distortion Guitar|Guitar Harmonics|"
    "Acoustic Bass|Finger Bass|Pick Bass|Fretless Bass|Slap Bass 1|Slap Bass 2|Synth Bass 1|Synth Bass 2|"
    "Violin|Viola|Cello|Contrabass|Tremolo Strings|Pizzicato Strings|Harp|Timpani|"
    "Strings 1|Strings 2|Synth Strings 1|Synth Strings 2|Choir Aahs|Voice Oohs|Synth Voice|Orchestra Hit|"
    "Trumpet|Trombone|Tuba|Muted Trumpet|French Horn|Brass Section|Synth Brass 1|Synth Brass 2|"
    "Soprano Sax|Alto Sax|Tenor Sax|Baritone Sax|Oboe|English Horn|Bassoon|Clarinet|"
    "Piccolo|Flute|Recorder|Pan Flute|Blown Bottle|Shakuhachi|Whistle|Ocarina|"
    "Square Lead|Saw Lead|Calliope|Chiff Lead|Charang|Voice Lead|Fifths|Bass + Lead|"
    "New Age Pad|Warm Pad|Polysynth Pad|Choir Pad|Bowed Pad|Metallic Pad|Halo Pad|Sweep Pad|"
    "Rain|Soundtrack|Crystal|Atmosphere|Brightness|Goblins|Echoes|Sci-Fi|"
    "Sitar|Banjo|Shamisen|Koto|Kalimba|Bagpipe|Fiddle|Shanai|"
    "Tinkle Bell|Agogo|Steel Drums|Woodblock|Taiko Drum|Melodic Tom|Synth Drum|Reverse Cymbal|"
    "Fret Noise|Breath Noise|Seashore|Bird Tweet|Telephone|Helicopter|Applause|Gunshot";

class VoiceBox : public QComboBox {
public:
    void showPopup() override {
        static const char *families[] = {"Piano", "Chromatic percussion", "Organ", "Guitar",
            "Bass", "Strings", "Ensemble", "Brass", "Reed", "Pipe", "Synth lead",
            "Synth pad", "Synth effects", "World", "Percussion", "Sound effects"};
        QMenu menu(this);
        auto addVoice = [this](QMenu *parent, int index) {
            auto *action = parent->addAction(itemText(index));
            action->setCheckable(true);
            action->setChecked(index == currentIndex());
            connect(action, &QAction::triggered, this, [this,index] { setCurrentIndex(index); });
        };
        addVoice(&menu, 0);
        menu.addSeparator();
        for (int family=0; family<16; ++family) {
            auto *group = menu.addMenu(tr(families[family]));
            for (int n=1; n<=8; ++n) addVoice(group, family*8+n);
        }
        menu.exec(mapToGlobal(QPoint(0,height())));
        hidePopup();
    }
};

QSlider *slider(const QString &name, int value) {
    auto *s = new QSlider(Qt::Horizontal);
    s->setRange(0, 127);
    s->setValue(value);
    s->setAccessibleName(name);
    s->setToolTip(name);
    s->setStyleSheet("QSlider:horizontal { min-width: 34px; }");
    s->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Fixed);
    return s;
}
}

AudioPreview *AudioPreview::instance() { return preview; }

AudioPreview::AudioPreview(QWidget *parent) : QWidget(parent) {
    preview = this;
    setObjectName("audioPreview");
    QSettings prefs;
    auto *layout = new QVBoxLayout(this);
    layout->setContentsMargins(6, 8, 6, 6);
    auto *top = new QHBoxLayout;
    layout->addLayout(top);
    route = new QComboBox;
    route->addItems({tr("External"), tr("Internal"), tr("Both")});
    route->setToolTip(tr("MIDI output"));
    route->setCurrentIndex(qBound(0, prefs.value("audio/route", External).toInt(), 2));
    top->addWidget(route);
    top->addWidget(new QLabel(tr("Master")));
    master = slider(tr("Master volume"), prefs.value("audio/master", 80).toInt());
    top->addWidget(master, 1);
    auto *stop = new QPushButton(tr("Panic"));
    stop->setToolTip(tr("Silence all internal notes"));
    top->addWidget(stop);
    connect(stop, &QPushButton::clicked, this, &AudioPreview::panic);

    auto *bankRow = new QHBoxLayout;
    layout->addLayout(bankRow);
    banks = new QComboBox;
    banks->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Fixed);
    banks->addItem(tr("Apple General MIDI"), QString());
    for (const QString &path : prefs.value("audio/banks").toStringList())
        banks->addItem(QFileInfo(path).fileName(), path);
    banks->setCurrentIndex(qMax(0, banks->findData(prefs.value("audio/bank", ""))));
    bankRow->addWidget(banks, 1);
    auto *add = new QPushButton("+");
    add->setToolTip(tr("Add SoundFont or DLS bank"));
    add->setFixedWidth(26);
    bankRow->addWidget(add);
    connect(add, &QPushButton::clicked, this, [this] {
        QString path = QFileDialog::getOpenFileName(this, tr("Sound bank"), {}, tr("Sound banks (*.sf2 *.dls)"));
        if (path.isEmpty()) return;
        if (banks->findData(path) < 0) {
            banks->addItem(QFileInfo(path).fileName(), path);
            QStringList paths = QSettings().value("audio/banks").toStringList();
            paths << path;
            QSettings().setValue("audio/banks", paths);
        }
        banks->setCurrentIndex(banks->findData(path));
    });
    error = new QLabel;
    error->setWordWrap(true);
    layout->addWidget(error);
    auto *scroll = new QScrollArea;
    scroll->setFrameShape(QFrame::NoFrame);
    scroll->setWidgetResizable(true);
    layout->addWidget(scroll, 1);
    auto *rows = new QWidget;
    scroll->setWidget(rows);
    auto *grid = new QGridLayout(rows);
    grid->setContentsMargins(0, 0, 0, 0);
    grid->setHorizontalSpacing(3);
    grid->setVerticalSpacing(1);
    grid->setColumnStretch(1, 4);
    grid->setColumnStretch(2, 2);
    grid->setColumnStretch(3, 1);
    int column = 0;
    for (auto label : {"Ch", "Voice", "Level", "Pan", "M", "S"})
        grid->addWidget(new QLabel(tr(label)), 0, column++, Qt::AlignCenter);
    const auto names = QString::fromLatin1(voices).split('|');
    for (int i = 0; i < 16; ++i) {
        auto &c = channels[i];
        auto button = [&](QString text, QString help, int col) {
            auto *b = new QPushButton(text);
            b->setFixedSize(col ? 22 : 27, 22);
            b->setToolTip(help);
            b->setCheckable(col != 0);
            grid->addWidget(b, i+1, col);
            return b;
        };
        c.activity = button(QString::number(i+1), tr("Audition channel"), 0);
        c.voice = new VoiceBox;
        c.voice->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Fixed);
        c.voice->setMinimumWidth(110);
        if (i == 9) {
            c.voice->addItem(tr("Drum Kit"));
            c.voice->setEnabled(false);
        } else {
            c.voice->addItem(tr("Score"), -1);
            for (int p = 0; p < names.size(); ++p)
                c.voice->addItem(QString("%1  %2").arg(p+1).arg(names[p]), p);
        }
        c.voice->setToolTip(i == 9 ? tr("GM percussion") : tr("Follow score program changes (default piano)"));
        grid->addWidget(c.voice, i+1, 1);
        grid->addWidget(c.gain = slider(tr("Channel volume"), 100), i+1, 2);
        grid->addWidget(c.pan = slider(tr("Pan"), 64), i+1, 3);
        c.mute = button("M", tr("Mute"), 4);
        c.solo = button("S", tr("Solo"), 5);
        connect(c.activity, &QPushButton::clicked, this, [this,i] {
            if (!synth) return;
            send(0x90+i, i == 9 ? 38 : 60, 88, 360);
        });
        connect(c.voice, QOverload<int>::of(&QComboBox::currentIndexChanged), this, [this,i] {
            auto &c = channels[i];
            c.voice->setToolTip(c.voice->currentIndex() ? c.voice->currentText() : tr("Follow score program changes (default piano)"));
            if (!restoring && synth) {
                synth->send(0xc0+i, c.voice->currentIndex() ? c.voice->currentIndex()-1 : c.program, 0);
            }
        });
        for (auto s : {c.gain, c.pan})
            connect(s, &QSlider::valueChanged, this, [this,i] { updateChannel(i); });
        for (auto b : {c.mute, c.solo})
            connect(b, &QPushButton::toggled, this, [this] {
                for (int j=0; j<16; ++j) updateChannel(j);
            });
    }
    grid->setRowStretch(17, 1);
    auto *fx = new QHBoxLayout;
    layout->addLayout(fx);
    fx->addWidget(new QLabel(tr("Reverb")));
    fx->addWidget(reverb = slider(tr("Reverb send"), 40), 1);
    fx->addWidget(new QLabel(tr("Chorus")));
    fx->addWidget(chorus = slider(tr("Chorus send"), 0), 1);
    for (auto s : {reverb, chorus})
        connect(s, &QSlider::valueChanged, this, [this,s](int v) {
            if (synth && !restoring)
                for (int i=0; i<16; ++i) synth->send(0xb0+i, s == reverb ? 91 : 93, v);
        });
    connect(master, &QSlider::valueChanged, this, [this](int v) {
        QSettings().setValue("audio/master", v);
        if (synth) synth->volume(v / 127.f);
    });
    for (auto box : {route, banks})
        connect(box, QOverload<int>::of(&QComboBox::currentIndexChanged), this, &AudioPreview::configure);
    configure();
}

bool AudioPreview::external() const { return route->currentIndex() != Internal; }

void AudioPreview::bindSpeaker(QAbstractButton *button) {
    auto refresh = [this,button] {
        bool on = route->currentIndex() != External;
        button->setChecked(on);

        button->setToolTip(tr("Internal MIDI preview • %1").arg(route->currentText()));
    };
    connect(route, QOverload<int>::of(&QComboBox::currentIndexChanged), button, refresh);
    connect(button, &QAbstractButton::clicked, this, [this](bool on) {
        route->setCurrentIndex(on ? qBound(1, QSettings().value("audio/last", Internal).toInt(), 2) : External);
    });
    refresh();
}

void AudioPreview::configure() {
    QSettings prefs;
    prefs.setValue("audio/route", route->currentIndex());
    prefs.setValue("audio/bank", banks->currentData());
    if (route->currentIndex() != External) prefs.setValue("audio/last", route->currentIndex());
    panic();
    synth.reset();
    error->hide();
    if (route->currentIndex() != External) {
        QString reason;
        const QString path = banks->currentData().toString();
        if (!path.isEmpty() && !QFileInfo(path).isFile()) reason = tr("Missing bank • %1").arg(path);
        else synth.reset(InternalSynth::open(path, reason));
        if (!synth) {
            error->setText(reason);
            error->show();
        }
    }
    for (auto &c : channels) c.activity->setEnabled(bool(synth));
    apply();
}

void AudioPreview::updateChannel(int i) {
    if (restoring || !synth) return;
    auto &c = channels[i];
    bool solo = false;
    for (auto &other : channels) solo |= other.solo->isChecked();
    bool silent = c.mute->isChecked() || (solo && !c.solo->isChecked());
    if (silent && !c.silent) silence(i);
    c.silent = silent;
    synth->send(0xb0+i, 7, silent ? 0 : c.level*c.gain->value()/127);
    synth->send(0xb0+i, 10, qBound(0, c.balance+c.pan->value()-64, 127));
}

void AudioPreview::apply() {
    if (!synth) return;
    synth->volume(master->value()/127.f);
    for (int i=0; i<16; ++i) {
        auto &c = channels[i];
        synth->send(0xc0+i, c.voice->currentIndex() ? c.voice->currentIndex()-1 : c.program, 0);
        synth->send(0xb0+i, 91, reverb->value());
        synth->send(0xb0+i, 93, chorus->value());
        updateChannel(i);
    }
}

void AudioPreview::silence(int i) {
    for (auto &token : channels[i].notes) ++token;
    synth->send(0xb0+i, 64, 0);
    synth->send(0xb0+i, 123, 0);
    synth->send(0xb0+i, 120, 0);
}

void AudioPreview::panic() {
    if (synth)
        for (int i=0; i<16; ++i) silence(i);
}

void AudioPreview::send(int status, int a, int b, int duration) {
    if (!synth) return;
    const int i = status & 15;
    auto &c = channels[i];
    switch (status & 0xf0) {
    case 0x80:
    case 0x90: {
        // A scheduled release must never cut off a newer attack of the same key.
        const auto token = ++c.notes[a];
        if ((status & 0xf0) == 0x90 && b) {
            if (c.silent) return;
            c.activity->setDown(true);
            const auto flash = ++c.flash;
            QTimer::singleShot(110, this, [this,i,flash] {
                if (channels[i].flash == flash) channels[i].activity->setDown(false);
            });
            if (duration > 0)
                QTimer::singleShot(duration, Qt::PreciseTimer, this, [this,i,a,token] {
                    if (synth && channels[i].notes[a] == token) synth->send(0x80+i,a,0);
                });
        }
        break;
    }
    case 0xc0:
        c.program = a;
        if (c.voice->currentIndex()) return;
        break;
    case 0xb0:
        if (a == 7 || a == 10) {
            (a == 7 ? c.level : c.balance) = b;
            updateChannel(i);
            return;
        }
        break;
    }
    synth->send(status,a,b);
}

// Versioned numeric settings only. A score cannot select output hardware or open a bank file.
QString AudioPreview::mix() const {
    QStringList fields = {"1", QString::number(reverb->value()), QString::number(chorus->value())};
    bool changed = reverb->value() != 40 || chorus->value();
    for (auto &c : channels) {
        int flags = c.mute->isChecked() + 2*c.solo->isChecked();
        changed |= flags || c.voice->currentIndex() || c.gain->value()!=100 || c.pan->value()!=64;
        fields << QString::number(c.voice->currentIndex()) << QString::number(c.gain->value())
               << QString::number(c.pan->value()) << QString::number(flags);
    }
    return changed ? fields.join(',') : QString();
}

void AudioPreview::restore(const QString &settings) {
    auto fields = settings.split(',');
    bool valid = fields.size()==67 && fields.first()=="1";
    panic();
    restoring = true;
    reverb->setValue(valid ? fields[1].toInt() : 40);
    chorus->setValue(valid ? fields[2].toInt() : 0);
    int pos = 3;
    for (auto &c : channels) {
        if (synth) {
            const int i = (pos-3)/4;
            synth->send(0xb0+i, 121, 0);
            synth->send(0xe0+i, 0, 64);
        }
        c.program = 0;
        c.level = 127;
        c.balance = 64;
        c.voice->setCurrentIndex(valid ? qBound(0,fields[pos].toInt(),c.voice->count()-1) : 0);
        c.gain->setValue(valid ? fields[pos+1].toInt() : 100);
        c.pan->setValue(valid ? fields[pos+2].toInt() : 64);
        int flags = valid ? fields[pos+3].toInt() : 0;
        c.mute->setChecked(flags & 1);
        c.solo->setChecked(flags & 2);
        pos += 4;
    }
    restoring = false;
    apply();
}
