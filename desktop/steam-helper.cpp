#include <steam/steam_api.h>
#include <chrono>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

namespace {
constexpr int maxWorkBytes = 65536;
constexpr AppId_t sigilwrightAppId = 5797700;

template <typename Result>
Result waitFor(SteamAPICall_t call) {
    if (call == k_uAPICallInvalid) throw std::runtime_error("Steam rejected call");
    bool failed = false;
    auto until = std::chrono::steady_clock::now() + std::chrono::seconds(12);
    while (!SteamUtils()->IsAPICallCompleted(call, &failed)) {
        if (std::chrono::steady_clock::now() >= until) throw std::runtime_error("Steam call timed out");
        std::this_thread::sleep_for(std::chrono::milliseconds(15));
    }
    Result result{};
    if (failed || !SteamUtils()->GetAPICallResult(call, &result, sizeof(result), Result::k_iCallback, &failed) || failed)
        throw std::runtime_error("Steam call failed");
    return result;
}

std::string hex(const std::string& bytes) {
    constexpr char digits[] = "0123456789abcdef";
    std::string result;
    result.reserve(bytes.size() * 2);
    for (unsigned char byte : bytes) {
        result += digits[byte >> 4];
        result += digits[byte & 15];
    }
    return result;
}

std::string unhex(const std::string& value) {
    if (value.size() % 2 || value.size() > maxWorkBytes * 2) throw std::runtime_error("Invalid work file");
    auto nibble = [](char digit) {
        if (digit >= '0' && digit <= '9') return digit - '0';
        if (digit >= 'a' && digit <= 'f') return digit - 'a' + 10;
        throw std::runtime_error("Invalid hex");
    };
    std::string result;
    result.reserve(value.size() / 2);
    for (size_t i = 0; i < value.size(); i += 2) result += static_cast<char>((nibble(value[i]) << 4) | nibble(value[i + 1]));
    return result;
}

SteamLeaderboard_t find(const std::string& name, bool create) {
    auto api = SteamUserStats();
    const auto call = create ? api->FindOrCreateLeaderboard(name.c_str(), k_ELeaderboardSortMethodDescending,
        k_ELeaderboardDisplayTypeNumeric) : api->FindLeaderboard(name.c_str());
    const auto result = waitFor<LeaderboardFindResult_t>(call);
    return result.m_bLeaderboardFound ? result.m_hSteamLeaderboard : 0;
}

std::string rows(SteamLeaderboard_t board, int from, int to, bool ownRow) {
    if (!board) return R"({"total":0,"rows":[]})";
    auto api = SteamUserStats();
    auto user = SteamUser()->GetSteamID();
    const auto result = waitFor<LeaderboardScoresDownloaded_t>(ownRow
        ? api->DownloadLeaderboardEntriesForUsers(board, &user, 1)
        : api->DownloadLeaderboardEntries(board, k_ELeaderboardDataRequestGlobal, from, to));
    std::ostringstream json;
    json << "{\"total\":" << api->GetLeaderboardEntryCount(board) << ",\"rows\":[";
    bool first = true;
    for (int i = 0; i < result.m_cEntryCount; i++) {
        int32 details[k_cLeaderboardDetailsMax]{};
        LeaderboardEntry_t entry{};
        if (!api->GetDownloadedLeaderboardEntry(result.m_hSteamLeaderboardEntries, i, &entry, details, k_cLeaderboardDetailsMax))
            throw std::runtime_error("Could not read Steam leaderboard entry");
        if (!first) json << ',';
        first = false;
        json << "{\"steamId\":\"" << entry.m_steamIDUser.ConvertToUint64()
            << "\",\"score\":" << entry.m_nScore << ",\"rank\":" << entry.m_nGlobalRank
            << ",\"attachment\":\"" << (entry.m_hUGC == k_UGCHandleInvalid ? 0 : entry.m_hUGC)
            << "\",\"nameHex\":\"" << hex(SteamFriends()->GetFriendPersonaName(entry.m_steamIDUser)) << "\",\"details\":[";
        for (int j = 0; j < entry.m_cDetails && j < k_cLeaderboardDetailsMax; j++) {
            if (j) json << ',';
            json << details[j];
        }
        json << "]}";
    }
    json << "]}";
    return json.str();
}

int32 countBits(int32 mask) {
    int32 count = 0;
    for (; mask; mask &= mask - 1) ++count;
    return count;
}

int32 mergeCollection(const char* stat, int32 mask) {
    auto api = SteamUserStats();
    int32 previous;
    if (!api->GetStat(stat, &previous) || previous < 0)
        throw std::runtime_error("Could not read Steam collection progress");
    const auto next = previous | mask;
    if (next != previous && !api->SetStat(stat, next))
        throw std::runtime_error("Could not update Steam collection progress");
    return countBits(next);
}

struct StatsStored {
    CCallbackManual<StatsStored, UserStatsStored_t> callback;
    EResult result = k_EResultNone;
    void receive(UserStatsStored_t* event) {
        if (CGameID(event->m_nGameID).AppID() == sigilwrightAppId) result = event->m_eResult;
    }
};

void storeAchievements(const std::vector<std::string>& args) {
    auto api = SteamUserStats();
    const auto named = mergeCollection("ATLAS_NAMED_FLAGS", std::stoi(args.at(1)));
    const auto curios = mergeCollection("ATLAS_CURIO_FLAGS_1", std::stoi(args.at(2))) +
        mergeCollection("ATLAS_CURIO_FLAGS_2", std::stoi(args.at(3)));
    if (!api->SetStat("ATLAS_NAMED_COUNT", named) || !api->SetStat("ATLAS_CURIO_COUNT", curios))
        throw std::runtime_error("Could not set Steam achievement progress");
    if ((named == 9 && !api->SetAchievement("ACH_ATLAS_NAMED")) ||
        (curios == 42 && !api->SetAchievement("ACH_ATLAS_CURIO")) ||
        (args.at(4) == "1" && !api->SetAchievement("ACH_STAR_MELODY")))
        throw std::runtime_error("Could not unlock Steam achievement");

    // Drain earlier callbacks before waiting for confirmation of this write.
    SteamAPI_RunCallbacks();
    StatsStored stored;
    stored.callback.Register(&stored, &StatsStored::receive);
    if (!api->StoreStats()) throw std::runtime_error("Steam refused achievement progress");
    const auto until = std::chrono::steady_clock::now() + std::chrono::seconds(5);
    while (stored.result == k_EResultNone && std::chrono::steady_clock::now() < until) {
        SteamAPI_RunCallbacks();
        std::this_thread::sleep_for(std::chrono::milliseconds(15));
    }
    if (stored.result != k_EResultOK) throw std::runtime_error("Steam could not confirm achievement progress");
}

// Steam API language codes are lowercase ASCII words. Keep malformed values
// out of the JSON response without losing the account ID or server time.
std::string languageCode(const char* code) {
    const std::string value = code ? code : "";
    return value.find_first_not_of("abcdefghijklmnopqrstuvwxyz") == std::string::npos ? value : "";
}

std::string execute(const std::vector<std::string>& args) {
    const auto& op = args.at(0);
    auto storage = SteamRemoteStorage();
    if (op == "info") {
        return "{\"appId\":" + std::to_string(SteamUtils()->GetAppID())
            + ",\"steamId\":\"" + std::to_string(SteamUser()->GetSteamID().ConvertToUint64())
            + "\",\"gameLanguage\":\"" + languageCode(SteamApps()->GetCurrentGameLanguage())
            + "\",\"uiLanguage\":\"" + languageCode(SteamUtils()->GetSteamUILanguage())
            + "\",\"time\":" + std::to_string(SteamUtils()->GetServerRealTime()) + "}";
    }
    if (op == "achievements") {
        storeAchievements(args);
        return "true";
    }
    if (op == "list" || op == "mine")
        return rows(find(args.at(1), false), op == "list" ? std::stoi(args.at(2)) : 0,
            op == "list" ? std::stoi(args.at(3)) : 0, op == "mine");
    if (op == "upload") {
        std::vector<int32> details;
        for (size_t i = 4; i < args.size(); i++) details.push_back(std::stoi(args.at(i)));
        const auto board = find(args.at(1), true);
        if (!board) throw std::runtime_error("Could not create leaderboard");
        const auto method = args.at(2) == "best" ? k_ELeaderboardUploadScoreMethodKeepBest : k_ELeaderboardUploadScoreMethodForceUpdate;
        const auto result = waitFor<LeaderboardScoreUploaded_t>(SteamUserStats()->UploadLeaderboardScore(board, method,
            std::stoi(args.at(3)), details.data(), static_cast<int>(details.size())));
        if (!result.m_bSuccess) throw std::runtime_error("Steam refused leaderboard score");
        return result.m_bScoreChanged ? "true" : "false";
    }
    if (op == "share") {
        const auto bytes = unhex(args.at(2));
        if (!storage->FileWrite(args.at(1).c_str(), bytes.data(), static_cast<int32>(bytes.size())))
            throw std::runtime_error("Could not write Steam Cloud file");
        const auto result = waitFor<RemoteStorageFileShareResult_t>(storage->FileShare(args.at(1).c_str()));
        if (result.m_eResult != k_EResultOK) throw std::runtime_error("Steam file share result " + std::to_string(result.m_eResult));
        return "\"" + std::to_string(result.m_hFile) + "\"";
    }
    if (op == "attach") {
        const auto board = find(args.at(1), false);
        const auto result = waitFor<LeaderboardUGCSet_t>(SteamUserStats()->AttachLeaderboardUGC(board, std::stoull(args.at(2))));
        if (result.m_eResult != k_EResultOK) throw std::runtime_error("Steam attachment result " + std::to_string(result.m_eResult));
        return "true";
    }
    if (op == "discard") return storage->FileDelete(args.at(1).c_str()) ? "true" : "false";
    if (op == "download") {
        const auto handle = std::stoull(args.at(1));
        const auto result = waitFor<RemoteStorageDownloadUGCResult_t>(storage->UGCDownload(handle, 0));
        if (result.m_eResult != k_EResultOK) throw std::runtime_error("Steam download result " + std::to_string(result.m_eResult));
        if (result.m_nSizeInBytes <= 0 || result.m_nSizeInBytes > maxWorkBytes)
            throw std::runtime_error("Invalid work file size");
        std::string bytes(result.m_nSizeInBytes, '\0');
        if (storage->UGCRead(handle, bytes.data(), result.m_nSizeInBytes, 0, k_EUGCRead_Close) != result.m_nSizeInBytes)
            throw std::runtime_error("Incomplete Steam file");
        return "\"" + hex(bytes) + "\"";
    }
    throw std::runtime_error("Unknown Steam operation");
}
}

int main() {
    if (!SteamAPI_Init()) {
        std::cout << R"({"error":"Steamworks initialization failed"})" << std::endl;
        return 1;
    }
    if (SteamUtils()->GetAppID() != sigilwrightAppId) {
        std::cout << R"({"error":"Steamworks App ID does not match 5797700"})" << std::endl;
        SteamAPI_Shutdown();
        return 1;
    }
    std::string line;
    while (std::getline(std::cin, line)) {
        try {
            std::istringstream input(line);
            std::vector<std::string> args;
            std::string field;
            while (std::getline(input, field, '\t')) args.push_back(field);
            const auto result = execute(args);
            std::cout << "{\"result\":" << result << "}" << std::endl;
        } catch (const std::exception& error) {
            std::cout << "{\"errorHex\":\"" << hex(error.what()) << "\"}" << std::endl;
        }
        SteamAPI_RunCallbacks();
    }
    SteamAPI_Shutdown();
}
