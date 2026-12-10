#include "itdr.h"
#include <fstream>
#include <iomanip>
#include <iostream>

// =====================================================================
// Part B: Risk Scoring, Watchlist & Report Export (Umaima)
//
// Functions in this file:
//   rankRiskAndWatchlist - combined risk score, custom insertion sort,
//                          watchlist.txt, custom binary search check
//   exportReport         - writes findings_report.txt
//   printAlerts          - shared alert table printer (screen or file)
//
// Combined Risk = (Excess Access Count * 5) + Alert Points
// Alert Points: LOW = 1, MEDIUM = 3, HIGH = 5, CRITICAL = 10
// =====================================================================

// RiskRow and SearchStep are declared in itdr.h.

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
static int severityPoints(Severity s) {
    switch (s) {
        case LOW:      return 1;
        case MEDIUM:   return 3;
        case HIGH:     return 5;
        case CRITICAL: return 10;
    }
    return 0;
}

static const char* severityName(Severity s) {
    switch (s) {
        case LOW:      return "LOW";
        case MEDIUM:   return "MEDIUM";
        case HIGH:     return "HIGH";
        case CRITICAL: return "CRITICAL";
    }
    return "?";
}

// minutes from midnight -> "HH:MM"
static std::string formatTime(int minutes) {
    int h = minutes / 60;
    int m = minutes % 60;
    std::string r;
    if (h < 10) r += "0";
    r += std::to_string(h);
    r += ":";
    if (m < 10) r += "0";
    r += std::to_string(m);
    return r;
}

// Ordering for the risk table: higher score first, ties by account id.
static bool riskComesBefore(const RiskRow& a, const RiskRow& b) {
    if (a.score != b.score) return a.score > b.score;
    return a.id < b.id;
}

// Build one RiskRow per ACCOUNT, then sort with a hand-written insertion sort.
void buildRiskRows(const std::vector<Entity>& entities,
                   const std::vector<int>& excessCount,
                   const std::vector<Alert>& alerts,
                   std::vector<RiskRow>& rows) {
    rows.clear();
    for (size_t i = 0; i < entities.size(); i++) {
        if (entities[i].type != ACCOUNT) continue;

        RiskRow r;
        r.id = entities[i].id;
        r.name = entities[i].name;
        r.excess = (i < excessCount.size()) ? excessCount[i] : 0;
        r.alertPoints = 0;
        for (size_t k = 0; k < alerts.size(); k++) {
            if (alerts[k].accountId == r.id) {
                r.alertPoints += severityPoints(alerts[k].severity);
            }
        }
        r.score = r.excess * 5 + r.alertPoints;
        rows.push_back(r);
    }

    // Custom insertion sort (score descending)
    for (size_t i = 1; i < rows.size(); i++) {
        RiskRow key = rows[i];
        int j = (int)i - 1;
        while (j >= 0 && riskComesBefore(key, rows[j])) {
            rows[j + 1] = rows[j];
            j--;
        }
        rows[j + 1] = key;
    }
}

static void printRiskTable(const std::vector<RiskRow>& rows, std::ostream& out) {
    out << std::left << std::setw(6) << "Rank" << std::setw(9) << "Account" << std::setw(12) << "Name"
        << std::setw(8) << "Excess" << std::setw(12) << "AlertPts" << std::setw(7) << "Score"
        << "Watchlist" << std::endl;
    for (size_t i = 0; i < rows.size(); i++) {
        out << std::left << std::setw(6) << (i + 1) << std::setw(9) << rows[i].id
            << std::setw(12) << rows[i].name << std::setw(8) << rows[i].excess
            << std::setw(12) << rows[i].alertPoints << std::setw(7) << rows[i].score
            << (rows[i].score >= WATCHLIST_THRESHOLD ? "YES" : "NO") << std::endl;
    }
}

// Watchlist = accounts at or above the threshold, sorted by account id
// (custom insertion sort) so that binary search can be used on it.
void buildWatchlist(const std::vector<RiskRow>& rows, std::vector<RiskRow>& watchlist) {
    watchlist.clear();
    for (size_t i = 0; i < rows.size(); i++) {
        if (rows[i].score >= WATCHLIST_THRESHOLD) watchlist.push_back(rows[i]);
    }
    for (size_t i = 1; i < watchlist.size(); i++) {
        RiskRow key = watchlist[i];
        int j = (int)i - 1;
        while (j >= 0 && key.id < watchlist[j].id) {
            watchlist[j + 1] = watchlist[j];
            j--;
        }
        watchlist[j + 1] = key;
    }
}

// Custom binary search on a watchlist sorted by account id (ascending).
// Every comparison is recorded in steps so it can be shown to the user.
int binarySearchWatchlist(const std::vector<RiskRow>& watchlist, const std::string& id,
                          std::vector<SearchStep>& steps) {
    steps.clear();
    int lo = 0;
    int hi = (int)watchlist.size() - 1;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        SearchStep st;
        st.low = lo;
        st.high = hi;
        st.mid = mid;
        st.midId = watchlist[mid].id;
        if (watchlist[mid].id == id) {
            st.result = 0;
            steps.push_back(st);
            return mid;
        }
        if (watchlist[mid].id < id) {
            st.result = 1;            // target is bigger: search the right half
            lo = mid + 1;
        } else {
            st.result = -1;           // target is smaller: search the left half
            hi = mid - 1;
        }
        steps.push_back(st);
    }
    return NOT_FOUND;
}

// ---------------------------------------------------------------------
// printAlerts: shared by the menu (std::cout) and the report (file)
// ---------------------------------------------------------------------
void printAlerts(const std::vector<Alert>& alerts, std::ostream& out) {
    if (alerts.empty()) {
        out << "No alerts." << std::endl;
        return;
    }
    out << std::left << std::setw(4) << "#" << std::setw(10) << "Severity" << std::setw(7) << "Time"
        << std::setw(9) << "Account" << std::setw(22) << "Rule" << "Details" << std::endl;
    for (size_t i = 0; i < alerts.size(); i++) {
        out << std::left << std::setw(4) << (i + 1) << std::setw(10) << severityName(alerts[i].severity)
            << std::setw(7) << formatTime(alerts[i].minutes) << std::setw(9) << alerts[i].accountId
            << std::setw(22) << alerts[i].ruleName << alerts[i].details << std::endl;
    }
}

// ---------------------------------------------------------------------
// rankRiskAndWatchlist
// ---------------------------------------------------------------------
void rankRiskAndWatchlist(const std::vector<Entity>& entities,
                          const std::vector<int>& excessCount,
                          const std::vector<Alert>& alerts) {
    std::vector<RiskRow> rows;
    buildRiskRows(entities, excessCount, alerts, rows);

    std::cout << "=== RISK RANKING (Combined Risk = Excess x 5 + Alert Points) ===" << std::endl;
    printRiskTable(rows, std::cout);

    std::vector<RiskRow> watchlist;
    buildWatchlist(rows, watchlist);

    std::ofstream wf("watchlist.txt");
    if (!wf.is_open()) {
        std::cout << "ERROR: could not write watchlist.txt" << std::endl;
    } else {
        wf << "# id,name,score (sorted by account id)" << std::endl;
        for (size_t i = 0; i < watchlist.size(); i++) {
            wf << watchlist[i].id << "," << watchlist[i].name << "," << watchlist[i].score << std::endl;
        }
        std::cout << "\nWatchlist (score >= " << WATCHLIST_THRESHOLD << "): " << watchlist.size()
                  << " account(s) saved to watchlist.txt" << std::endl;
    }

    // Binary search check
    std::string token;
    std::cout << "Check an account against the watchlist (id or name, or - to skip): ";
    if (!(std::cin >> token)) {
        std::cin.clear();
        std::cin.ignore(10000, '\n');
        std::cout << "Skipped." << std::endl;
        return;
    }
    if (token == "-") return;

    int idx = findEntityIndex(entities, token);
    if (idx == NOT_FOUND || entities[idx].type != ACCOUNT) {
        std::cout << "'" << token << "' is not a known account." << std::endl;
        return;
    }
    std::vector<SearchStep> trace;
    int pos = binarySearchWatchlist(watchlist, entities[idx].id, trace);
    int steps = (int)trace.size();
    if (pos == NOT_FOUND) {
        std::cout << entities[idx].id << " (" << entities[idx].name << ") is NOT on the watchlist ("
                  << steps << " comparison(s))." << std::endl;
    } else {
        std::cout << entities[idx].id << " (" << entities[idx].name << ") IS on the watchlist with score "
                  << watchlist[pos].score << " (found in " << steps << " comparison(s))." << std::endl;
    }
}

// ---------------------------------------------------------------------
// exportReport -> findings_report.txt
// ---------------------------------------------------------------------

// True if 'list' already holds this id.
static bool containsId(const std::vector<std::string>& list, const std::string& id) {
    for (size_t i = 0; i < list.size(); i++) {
        if (list[i] == id) return true;
    }
    return false;
}

// Unique account ids that triggered a given rule.
static void accountsForRule(const std::vector<Alert>& alerts, const std::string& rule,
                            std::vector<std::string>& result) {
    result.clear();
    for (size_t i = 0; i < alerts.size(); i++) {
        if (alerts[i].ruleName == rule && !containsId(result, alerts[i].accountId)) {
            result.push_back(alerts[i].accountId);
        }
    }
}

static std::string joinIds(const std::vector<std::string>& ids) {
    std::string r;
    for (size_t i = 0; i < ids.size(); i++) {
        if (i > 0) r += ", ";
        r += ids[i];
    }
    return r;
}

void exportReport(const std::vector<Entity>& entities,
                  const std::vector<Need>& needs,
                  const std::vector<int>& excessCount,
                  const std::vector<Alert>& sortedAlerts) {
    std::ofstream out("findings_report.txt");
    if (!out.is_open()) {
        std::cout << "ERROR: could not create findings_report.txt" << std::endl;
        return;
    }

    std::vector<RiskRow> rows;
    buildRiskRows(entities, excessCount, sortedAlerts, rows);

    int accounts = 0;
    int accountsWithExcess = 0;
    int totalExcess = 0;
    for (size_t i = 0; i < entities.size(); i++) {
        if (entities[i].type != ACCOUNT) continue;
        accounts++;
        int c = (i < excessCount.size()) ? excessCount[i] : 0;
        totalExcess += c;
        if (c > 0) accountsWithExcess++;
    }
    int sevCount[4] = {0, 0, 0, 0};
    for (size_t i = 0; i < sortedAlerts.size(); i++) {
        sevCount[(int)sortedAlerts[i].severity]++;
    }
    int onWatchlist = 0;
    for (size_t i = 0; i < rows.size(); i++) {
        if (rows[i].score >= WATCHLIST_THRESHOLD) onWatchlist++;
    }

    out << "ACCESS DOMINO ITDR & EDR - FINDINGS REPORT" << std::endl;
    out << "Programming Fundamentals (CS-111), Air University, Islamabad" << std::endl;
    out << std::endl;

    out << "1. SUMMARY" << std::endl;
    out << "Accounts analysed: " << accounts << std::endl;
    out << "Accounts with excess access: " << accountsWithExcess << std::endl;
    out << "Total excess access items: " << totalExcess << std::endl;
    out << "Total alerts: " << sortedAlerts.size() << " (CRITICAL " << sevCount[CRITICAL]
        << ", HIGH " << sevCount[HIGH] << ", MEDIUM " << sevCount[MEDIUM]
        << ", LOW " << sevCount[LOW] << ")" << std::endl;
    out << "Accounts on watchlist (score >= " << WATCHLIST_THRESHOLD << "): " << onWatchlist << std::endl;
    if (!rows.empty()) {
        out << "Highest risk account: " << rows[0].id << " (" << rows[0].name
            << ") with score " << rows[0].score << std::endl;
    }
    out << std::endl;

    out << "2. EXCESS ACCESS" << std::endl;
    // Reuse Arooj's report by pointing std::cout at the file for a moment.
    std::streambuf* original = std::cout.rdbuf(out.rdbuf());
    std::vector<int> unused;
    generateExcessAccessReport(entities, needs, unused, true);
    std::cout.rdbuf(original);
    out << std::endl;

    out << "3. ALERTS (sorted by severity, then earliest time)" << std::endl;
    printAlerts(sortedAlerts, out);
    out << std::endl;

    out << "4. RISK TABLE" << std::endl;
    printRiskTable(rows, out);
    out << std::endl;

    out << "5. REMEDIATION RECOMMENDATIONS" << std::endl;
    int recNo = 1;
    for (size_t i = 0; i < entities.size(); i++) {
        if (entities[i].type != ACCOUNT) continue;
        int c = (i < excessCount.size()) ? excessCount[i] : 0;
        if (c > 0) {
            out << recNo++ << ". " << entities[i].id << " (" << entities[i].name
                << "): remove or correct the group memberships and nested groups that give access to "
                << c << " target(s) not listed in needs. Use the What-If simulation to find the single "
                << "permission whose removal fixes the most." << std::endl;
        }
    }

    const char* ruleNames[6] = {"PERM_TAMPERING", "UNAUTHORIZED_PROCESS", "REPEATED_DENIALS",
                                "PATH_PROBING", "OFF_HOURS", "BURST"};
    const char* advice[6] = {
        "attempted to add members or grant permissions. Investigate, reset credentials and review recent permission changes.",
        "ran processes on protected endpoints. Isolate and scan the endpoint and confirm the process was authorised.",
        "had repeated denied attempts. Enforce account lockout and multi-factor authentication.",
        "touched entities along an attack path. Break the path by removing the over-broad group nesting.",
        "was active outside operating hours. Confirm with the account owner that the activity was legitimate.",
        "generated a burst of activity. Check for scripted or automated use of the account."
    };
    for (int r = 0; r < 6; r++) {
        std::vector<std::string> ids;
        accountsForRule(sortedAlerts, ruleNames[r], ids);
        if (!ids.empty()) {
            out << recNo++ << ". " << ruleNames[r] << ": " << joinIds(ids) << " " << advice[r] << std::endl;
        }
    }
    if (onWatchlist > 0) {
        out << recNo++ << ". Review the " << onWatchlist
            << " watchlisted account(s) regularly until their risk score falls below "
            << WATCHLIST_THRESHOLD << "." << std::endl;
    }
    if (recNo == 1) {
        out << "No issues requiring remediation were found." << std::endl;
    }

    std::cout << "Report written to findings_report.txt" << std::endl;
}
