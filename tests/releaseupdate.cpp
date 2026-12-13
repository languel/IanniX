#include <QtTest>
#include "../misc/releaseupdate.h"

class ReleaseUpdateTest : public QObject {
    Q_OBJECT
private slots:
    void compareVersions() {
        QJsonObject release{{"tag_name", "v0.9.21-arm64"}, {"draft", false}, {"prerelease", false}};
        QCOMPARE(ReleaseUpdate::newerVersion(release, "0.9.20"), QString("0.9.21"));
        QCOMPARE(ReleaseUpdate::releasePage("0.9.21"),
                 QUrl("https://github.com/languel/IanniX/releases/tag/v0.9.21-arm64"));
        for (const QString current : {"0.9.21", "0.9.22", "0.10.0", "1.0.0", "", "0.9.20-beta"})
            QVERIFY(ReleaseUpdate::newerVersion(release, current).isEmpty());
        release["tag_name"] = "v0.10.0-arm64";
        QCOMPARE(ReleaseUpdate::newerVersion(release, "0.9.99"), QString("0.10.0"));
    }

    void ignoreInvalidOrUnpublished() {
        QVERIFY(ReleaseUpdate::newerVersion({}, "0.9.21").isEmpty());
        QJsonObject release{{"tag_name", "v0.9.22-arm64"}};
        QVERIFY(ReleaseUpdate::newerVersion(release, "0.9.21").isEmpty());
        release["draft"] = true;
        release["prerelease"] = false;
        QVERIFY(ReleaseUpdate::newerVersion(release, "0.9.21").isEmpty());
        release["draft"] = false;
        release["prerelease"] = true;
        QVERIFY(ReleaseUpdate::newerVersion(release, "0.9.21").isEmpty());
        release["prerelease"] = false;
        for (const QString tag : {"v0.9.22", "v0.9.22-x86", "v0.9.22-beta-arm64", "v1.2-arm64", "<html>"}) {
            release["tag_name"] = tag;
            QVERIFY(ReleaseUpdate::newerVersion(release, "0.9.21").isEmpty());
        }
    }
};

QTEST_APPLESS_MAIN(ReleaseUpdateTest)
#include "releaseupdate.moc"
