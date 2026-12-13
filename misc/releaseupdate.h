#pragma once

#include <QJsonObject>
#include <QRegularExpression>
#include <QUrl>
#include <QVersionNumber>

namespace ReleaseUpdate {
inline QString newerVersion(const QJsonObject &release, const QString &installed) {
    if (release.value("draft").toBool(true) || release.value("prerelease").toBool(true))
        return {};

    static const QRegularExpression tagPattern(R"(^v([0-9]+\.[0-9]+\.[0-9]+)-arm64\z)");
    const QString tag = release.value("tag_name").toString();
    const auto match = tagPattern.match(tag);
    qsizetype end = 0;
    const auto current = QVersionNumber::fromString(installed, &end);
    if (!match.hasMatch() || current.segmentCount() != 3 || end != installed.size())
        return {};

    const auto version = match.captured(1);
    const auto latest = QVersionNumber::fromString(version, &end);
    if (end != version.size() || latest <= current)
        return {};

    return version;
}

inline QUrl releasePage(const QString &version) {
    return QUrl("https://github.com/languel/IanniX/releases/tag/v" + version + "-arm64");
}
}
