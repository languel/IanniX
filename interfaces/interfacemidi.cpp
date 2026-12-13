/*
    This file is part of IanniX, a graphical real-time open-source sequencer for digital art
    Copyright (C) 2010-2015 — IanniX Association

    Project Manager: Thierry Coduys (http://www.le-hub.org)
    Development:     Guillaume Jacquemin (https://www.buzzinglight.com)

    This file was written by Guillaume Jacquemin.

    IanniX is a free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

#include "interfacemidi.h"
#include "ui_interfacemidi.h"

#ifdef Q_OS_MAC
#include "interfaces/audiopreview.h"
#endif
#include <QTimer>

UiBool  InterfaceMidi::syncTransportIn  = true;
UiBool  InterfaceMidi::syncTransportOut = true;
QString InterfaceMidi::portInName    = "from_iannix";
QString InterfaceMidi::portOutName   = "to_iannix";

QString InterfaceMidi::midiNotes[12] = {"C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"};

InterfaceMidi::InterfaceMidi(QWidget *parent) :
    NetworkInterface(parent),
    ui(new Ui::InterfaceMidi) {
    ui->setupUi(this);
    ui->midiJack->setVisible(false);
    connect(ui->examples, SIGNAL(released()), SLOT(openExamples()));
    connect(ui->download, SIGNAL(released()), SLOT(downloadMidiJack()));

    portOutName = "From IanniX";
    portInName  = "To IanniX";

    try {
        portOut.insert(getPortName(portOutName), new RtMidiOut(RtMidi::UNSPECIFIED, portOutName.toStdString()));
        portIn .insert(getPortName(portInName),  new RtMidiIn (RtMidi::UNSPECIFIED, portInName .toStdString()));

#if !defined(__LINUX_ALSASEQ__) && !defined(__MACOSX_CORE__)
        if (portOut.value(getPortName(portOutName))->getPortCount() == 0)
            portOut.remove(getPortName(portOutName));
        if (portIn .value(getPortName(portInName)) ->getPortCount() == 0)
            portIn.remove(getPortName(portInName));
        if(ui->aliasPort->findText(portOutName) < 0)
            ui->aliasPort->addItem(portOutName);
#endif
#if defined(__LINUX_ALSASEQ__) || defined(__MACOSX_CORE__)
        if(portOut.value(getPortName(portOutName)) != 0)
            portOut.value(getPortName(portOutName))->openVirtualPort(portOutName.toStdString());
        if(portIn .value(getPortName(portInName)) != 0)
            portIn .value(getPortName(portInName)) ->openVirtualPort(portInName .toStdString());
        if(ui->aliasPort->findText(portOutName) < 0)
            ui->aliasPort->addItem(portOutName);
#endif
    } catch (RtError& err) {}
    if(portIn.value(getPortName(portInName))) {
        portIn.value(getPortName(portInName))->setCallback(&midiCallback, this);
        portIn.value(getPortName(portInName))->ignoreTypes(true, false, true);
    }

    //Interfaces link
    enable          .setAction(ui->enable,                       "interfaceMidiEnable");
    syncTransportIn .setAction(ui->syncTransportIn,              "interfaceMidiSyncTransportIn");
    syncTransportOut.setAction(ui->syncTransportOut,             "interfaceMidiSyncTransportOut");
    syncBpm         .setAction(ui->bpm,                          "interfaceMidiSyncBpm");
    MessageManager::aliases["midi_out"].setAction(ui->aliasPort, "interfaceMidiPortAlias");

    //syncClock.setAction(ui->syncClock,    "interfaceMidiSyncClock");
#ifdef Q_OS_WIN
    MessageManager::aliases["midi_out"] = QString("Microsoft GS Wavetable Synth");
#else
    MessageManager::aliases["midi_out"] = portOutName;
#endif
    syncBpm = 120;

    timerEvent(0);
    startTimer(5000);
}

QString InterfaceMidi::getNoteName(quint16 noteValue) {
    return QString("%1%2").arg(midiNotes[noteValue % 12]).arg((noteValue / 12)-1);
}


void InterfaceMidi::timerEvent(QTimerEvent*) {
    RtMidiIn *portListIn = new RtMidiIn();
    quint8 portListInCount = portListIn->getPortCount();
    for(quint8 portListInIndex = 0; portListInIndex < portListInCount ; portListInIndex++) {
        try {
            QString portName = getPortNameStd(portListIn->getPortName(portListInIndex));
            if((!portIn.contains(getPortName(portName))) && (portName != portOutName) && (!portName.toLower().contains("iannix"))) {
                portIn.insert(getPortName(portName), new RtMidiIn());
                portIn.value(getPortName(portName))->openPort(portListInIndex);
                portIn.value(getPortName(portName))->setCallback(&midiCallback, this);
                portIn.value(getPortName(portName))->ignoreTypes(true, true, true);
            }
        }
        catch(RtError &err) {}
    }
    delete portListIn;

    bool hasMidiJack = false;
    RtMidiOut *portListOut = new RtMidiOut();
    quint8 portListOutCount = portListOut->getPortCount();
    for(quint8 portListOutIndex = 0; portListOutIndex < portListOutCount ; portListOutIndex++) {
        try {
            QString portName = getPortNameStd(portListOut->getPortName(portListOutIndex));
            if(portName.trimmed().toLower() == "loopbe internal midi")
                hasMidiJack = true;
            if((!portOut.contains(getPortName(portName))) && (portName != portInName) && (!portName.toLower().contains("iannix"))) {
                if(ui->aliasPort->findText(portName) < 0)
                    ui->aliasPort->addItem(portName);
                portOut.insert(getPortName(portName), new RtMidiOut());
                portOut.value(getPortName(portName))->openPort(portListOutIndex);
            }
        }
        catch(RtError &err) {}
    }
    delete portListOut;

#ifdef Q_OS_WIN
    if(!hasMidiJack)  ui->midiJack->setVisible(true);
    else              ui->midiJack->setVisible(false);
#endif
}

bool InterfaceMidi::send(const Message &_message, QStringList *messageSent) {
    if(!enable)
        return false;

    Message message  = _message;
    quint8 channel   = qBound(1, (int)message.getMidiValue(0), 16);
    QString portname = message.getMidiPort();
    QString command  = message.getMidiCommand().toLower();

    //Send request
    if(command == "/notef") {
        message.setMidiValue(1, qBound(0, (int)(message.getMidiValue(1)*127.), 127));
        message.setMidiValue(2, qBound(0, (int)(message.getMidiValue(2)*127.), 127));
    }
    else if(command == "/ccf")
        message.setMidiValue(2, qBound(0, (int)(message.getMidiValue(2)*127.), 127));
    else if(command == "/pgmf")
        message.setMidiValue(1, message.getMidiValue(1)*127.);
    else if(command == "/bendf")
        message.setMidiValue(1, message.getMidiValue(1)*127.);


    const auto value = [&](int index, int limit = 127) {
        return qBound(0, int(message.getMidiValue(index)), limit);
    };
    int status, a = value(1), b = 0, duration = 0;
    if(command == "/note" || command == "/notef") {
        b = value(2);
        status = b ? STATUS_NOTEON : STATUS_NOTEOFF;
        duration = int(qBound(0., message.getMidiValue(3)*1000., double(INT_MAX)));
        message.setMidiValue(1, a, getNoteName(a));
        message.setMidiValue(3, message.getMidiValue(3), QString("%1 s.").arg(message.getMidiValue(3)));
    } else if(command == "/cc" || command == "/ccf") {
        status = STATUS_CTLCHG;
        b = value(2);
    } else if(command == "/pgm" || command == "/pgmf") {
        status = STATUS_PROGRAM;
    } else if(command == "/bend" || command == "/bendf") {
        status = STATUS_BEND;
        const int bend = value(1, 0x3fff);
        a = bend & 127;
        b = bend >> 7;
    } else return false;

    const int ch = channel - 1;
    bool external = portname != "internal";
#ifdef Q_OS_MAC
    if(auto *audio = AudioPreview::instance()) {
        audio->send(status | ch, a, b, duration);
        external &= audio->external();
    }
#endif
    if(external) {
        std::vector<unsigned char> bytes = {quint8(status | ch), quint8(a)};
        if(status != STATUS_PROGRAM) bytes.push_back(quint8(b));
        sendExternal(portname, bytes);
        // Release on the original destination even if routing changes mid-note.
        if(status == STATUS_NOTEON && duration > 0)
            QTimer::singleShot(duration, Qt::PreciseTimer, this, [this,portname,ch,a] {
                sendExternal(portname, {quint8(STATUS_NOTEOFF | ch), quint8(a), 0});
            });
    }

    //Log in console
    MessageManager::logSend(message, messageSent);

    return true;
}

void InterfaceMidi::sendExternal(const QString &port, std::vector<unsigned char> bytes) {
    if(auto *output = portOut.value(port)) {
        try {
            output->sendMessage(&bytes);
        } catch (RtError&) {}
    }
}

void InterfaceMidi::networkSynchro(bool start) {
#ifdef Q_OS_MAC
    if(auto *audio = AudioPreview::instance()) {
        if(!start) audio->panic();
        if(!audio->external()) return;
    }
#endif
    if(syncTransportOut) {
        if(start) {
            sendSPPTime(Transport::timeLocal);
            sendSPPStart();
        }
        else
            sendSPPStop();
    }
}

void InterfaceMidi::sendSPPStart() {
    std::vector<unsigned char> message;
    message.push_back(MIDI_CONTINUE);
    if(message.size() > 0) {
        foreach(RtMidiOut *port, portOut) {
            try {
                port->sendMessage(&message);
            } catch (RtError& err) {
            }
        }
    }
}
void InterfaceMidi::sendSPPStop() {
    std::vector<unsigned char> message;
    message.push_back(MIDI_STOP);
    if(message.size() > 0) {
        foreach(RtMidiOut *port, portOut) {
            try {
                port->sendMessage(&message);
            } catch (RtError& err) {
            }
        }
    }
}
void InterfaceMidi::sendSPPTime(qreal time) {
    quint16 slaveTime = (time / ((60. / syncBpm) / 16.)) / 4.;
    qint8 val2 = slaveTime / 128, val1 = slaveTime % 128;

    std::vector<unsigned char> message;
    message.push_back(MIDI_SPP);
    message.push_back(val1);
    message.push_back(val2);
    if(message.size() > 0) {
        foreach(RtMidiOut *port, portOut) {
            try {
                port->sendMessage(&message);
            } catch (RtError& err) {
            }
        }
    }
}

void InterfaceMidi::receivedMessage(const QString & destination, const QStringList & arguments) {
    if(!enable)
        return;

    mutex.lock();
    receivedMessages << qMakePair(destination, arguments);
    mutex.unlock();
}
void InterfaceMidi::networkManualParsing() {
    mutex.lock();
    while(receivedMessages.count()) {
        //Fire events (log, message and script mapping)
        QString command = receivedMessages.first().first;
        //foreach(const QString &commandArgs, receivedMessages.first().second) {
        for(quint16 i = 0 ; i < receivedMessages.first().second.count() ; i++) {
            if((receivedMessages.first().first == "note") && (i == 1))
                command += QString(" %1 (%2)").arg(receivedMessages.first().second.at(i)).arg(getNoteName(receivedMessages.first().second.at(i).toInt()));
            else
                command += " " + receivedMessages.first().second.at(i);
        }
        MessageManager::incomingMessage(MessageIncomming("midi", "midiin", QVariant(), receivedMessages.first().first, command, QStringList() << receivedMessages.first().second));
        receivedMessages.removeFirst();
    }
    while(receivedCommands.count()) {
        Application::synchroLoopGuard = this;
        Application::current->execute(receivedCommands.first(), ExecuteSourceNetwork);
        Application::synchroLoopGuard = 0;
        receivedCommands.removeFirst();
    }
    mutex.unlock();
}
void InterfaceMidi::receivedMidiRealtime(quint8 type, quint8 val1, quint8 val2) {
    if(syncTransportIn) {
        mutex.lock();
        if(type == MIDI_SPP) {
            qreal time = (128*val2 + val1) * 4 * ((60. / syncBpm) / 16);
            if(time == 0)   receivedCommands << COMMAND_FF;
            else            receivedCommands << QString("%1 %2").arg(COMMAND_GOTO).arg(time);
        }
        else if((type == MIDI_CLOCK) || (type == MIDI_TICK) || (type == MIDI_TIMECODE)) {
            //qreal delta = (60. / syncBpm) / 24.;
            //qreal slaveTime = midiMtc.decode(val1);
            //qDebug("TIMECODE %f", slaveTime);
        }
        else if(type == MIDI_CONTINUE)
            receivedCommands << COMMAND_PLAY;
        else if(type == MIDI_STOP)
            receivedCommands << COMMAND_STOP;
        else if(type == MIDI_START)
            receivedCommands << COMMAND_PLAY;
        mutex.unlock();
    }
}





qreal ExtMidiMTC::decode(quint16 msg) {
    int times[4]   = {0, 0, 0, 0};
    QString szType = "";
    int numFrames  = 100;
    qreal smpteTime = 0;

    int messageIndex        = msg >> 4;
    int value               = msg & 0x0F;
    int timeIndex           = messageIndex>>1;
    bool bNewFrame          = messageIndex % 4 == 0;

    if(bNewFrame) {
        times[kMTCFrames]++;
        if(times[kMTCFrames] >= numFrames) {
            times[kMTCFrames] %= numFrames;
            times[kMTCSeconds]++;
            if(times[kMTCSeconds] >= 60) {
                times[kMTCSeconds] %= 60;
                times[kMTCMinutes]++;
                if(times[kMTCMinutes] >= 60) {
                    times[kMTCMinutes] %= 60;
                    times[kMTCHours]++;
                }
            }
        }
        Q_ASSERT_X(numFrames > 0, "MTCDecoder", "Error in received MIDI Time Code");
        smpteTime = (qreal)(3600*times[kMTCHours] + 60*times[kMTCMinutes] + times[kMTCSeconds] + times[kMTCFrames]) / (qreal)numFrames;
    }


    if(messageIndex % 2 == 0)   times[timeIndex]  = value;
    else                        times[timeIndex] |= value<<4;

    if(messageIndex == 7) {
        times[kMTCHours] &= 0x1F;
        int smpteType = value >> 1;
        switch(smpteType) {
        case 0: numFrames = 24; szType = "24 fps"; break;
        case 1: numFrames = 25; szType = "25 fps"; break;
        case 2: numFrames = 30; szType = "30 fps (drop-frame)"; break;
        case 3: numFrames = 30; szType = "30 fps"; break;
        default: numFrames = 100; szType = " **** unknown SMPTE type ****";
        }
    }
    return smpteTime;
}

void InterfaceMidi::clear() {
    foreach(RtMidiIn  *port, portIn) {
        port->closePort();
        delete port;
    }
    portIn.clear();
    foreach(RtMidiOut *port, portOut) {
        port->closePort();
        delete port;
    }
    portOut.clear();
}
InterfaceMidi::~InterfaceMidi() {
    clear();
    delete ui;
}


void midiCallback(double, std::vector< unsigned char > *receivedMessage, void *userData) {
    InterfaceMidi *midi = (InterfaceMidi*)userData;
    quint8 receivedMessageBytes = receivedMessage->size();
    if(receivedMessageBytes > 0) {
        quint8 status = receivedMessage->at(0) & MASK_STATUS;
        quint8 channel = (receivedMessage->at(0) & MASK_CHANNEL) + 1;

        switch(status) {
        case MASK_STATUS: {
            quint8 msg1 = receivedMessage->at(0);
            if(msg1 == MIDI_SPP) {
                quint8 msg2 = receivedMessage->at(1);
                quint8 msg3 = receivedMessage->at(2);
                midi->receivedMidiRealtime(msg1, msg2, msg3);
            }
            else if (msg1 == MIDI_CLOCK)
                midi->receivedMidiRealtime(msg1, 0 ,0);
            else if (msg1 == MIDI_TIMECODE){
                quint8 msg2 = receivedMessage->at(1);
                midi->receivedMidiRealtime(msg1, msg2 ,0);
            }
            else
                midi->receivedMidiRealtime(msg1, 0, 0);
            break;
        }
        case STATUS_NOTEOFF:
        case STATUS_NOTEON: {
            quint8 velocity = receivedMessage->at(2);
            if ((status == STATUS_NOTEOFF) || (velocity == 0))
                midi->receivedMessage("note", QStringList() << QString::number(channel) << QString::number(receivedMessage->at(1)) << "0");
            else
                midi->receivedMessage("note", QStringList() << QString::number(channel) << QString::number(receivedMessage->at(1)) << QString::number(velocity));
        }
            break;
        case STATUS_AFTERTOUCH:
            midi->receivedMessage("after", QStringList() << QString::number(channel) << QString::number(receivedMessage->at(1)) << QString::number(receivedMessage->at(2)));
            break;
        case STATUS_PRESSURE:
            midi->receivedMessage("pressure", QStringList() << QString::number(channel) << QString::number(receivedMessage->at(1)));
            break;
        case STATUS_BEND:
            midi->receivedMessage("bend", QStringList() << QString::number(channel) << QString::number(receivedMessage->at(1)));
            break;
        case STATUS_CTLCHG:
            midi->receivedMessage("cc", QStringList() << QString::number(channel) << QString::number(receivedMessage->at(1)) << QString::number(receivedMessage->at(2)));
            break;
        case STATUS_PROGRAM:
            midi->receivedMessage("pgm", QStringList() << QString::number(channel) << QString::number(receivedMessage->at(1)));
            break;
        }
    }
}
