#include "itdr.h"
#include <fstream>
#include <iostream>
#include <sstream>

// =====================================================================
// wasm_bridge.cpp: WebAssembly bridge between the C++ engine and the
// website (Umaima, integration).
//
// This file is compiled together with loader.cpp, graph_search.cpp,
// excess_access.cpp, detect.cpp and risk_report.cpp (everything except
// main.cpp) into engine.wasm. The website calls bo_call("command ...")
// and receives JSON text back.
//
// The bridge does NOT re-implement the algorithms. Every result comes
// from the team's functions:
//   loadData, findEntityIndex, printEntityPermissions, findAttackPath,
//   generateExcessAccessReport, whatIfSimulation, detectSuspiciousActivity,
//   sortAlerts, buildHeatmap, buildRiskRows, buildWatchlist,
//   binarySearchWatchlist, rankRiskAndWatchlist, exportReport,
//   buildAttackScenario, mergeAttackEvents, simulateAttack, runMenu.
// Whatever those functions print to std::cout is captured and sent to
// the website too, so the "C++ console" panel shows their real output.
// =====================================================================

#define EXPORT(name) __attribute__((export_name(name)))

static std::vector<Entity> gEntities;
static std::vector<Permission> gPerms;
static std::vector<Need> gNeeds;
static std::vector<Event> gEvents;
static std::vector<Rule> gRules;
static bool gLoaded = false;
static std::string gResult;

// ---------------------------------------------------------------------
// Small helpers: JSON text, console capture
// ---------------------------------------------------------------------
static std::string jstr(const std::string& s) {
    std::string r = "\"";
    for (size_t i = 0; i < s.size(); i++) {
        char c = s[i];
        if (c == '"') r += "\\\"";
        else if (c == '\\') r += "\\\\";
        else if (c == '\n') r += "\\n";
        else if (c == '\r') continue;
        else if (c == '\t') r += "\\t";
        else if ((unsigned char)c < 0x20) r += " ";
        else r += c;
    }
    return r + "\"";
}
static std::string jint(int v) { return std::to_string(v); }
static std::string jbool(bool b) { return b ? "true" : "false"; }

// Redirects std::cout (and optionally std::cin) while a team function runs.
struct Capture {
    std::ostringstream out;
    std::istringstream in;
    std::streambuf* oldOut;
    std::streambuf* oldIn;
    explicit Capture(const std::string& input = "") : in(input) {
        oldOut = std::cout.rdbuf(out.rdbuf());
        oldIn = std::cin.rdbuf(in.rdbuf());
        std::cin.clear();
    }
    std::string text() { return out.str(); }
    ~Capture() {
        std::cout.rdbuf(oldOut);
        std::cin.rdbuf(oldIn);
        std::cin.clear();
    }
};

static const char* typeName(EntityType t) {
    switch (t) {
        case ACCOUNT: return "ACCOUNT";
        case GROUP: return "GROUP";
        case RESOURCE: return "RESOURCE";
        case ENDPOINT: return "ENDPOINT";
        default: return "UNKNOWN";
    }
}
static const char* permName(PermType t) {
    switch (t) {
        case READ: return "READ";
        case EDIT: return "EDIT";
        case MEMBER_OF: return "MEMBER_OF";
        case CONTROLS: return "CONTROLS";
        case CONTAINS: return "CONTAINS";
        default: return "UNKNOWN";
    }
}
static const char* actionName(ActionType a) {
    switch (a) {
        case LOGIN: return "LOGIN";
        case READ_ACT: return "READ";
        case EDIT_ACT: return "EDIT";
        case ADD_MEMBER: return "ADD_MEMBER";
        case GRANT: return "GRANT";
        case PROCESS_EXEC: return "PROCESS_EXEC";
        default: return "UNKNOWN";
    }
}
static const char* severityName(Severity s) {
    switch (s) {
        case LOW: return "LOW";
        case MEDIUM: return "MEDIUM";
        case HIGH: return "HIGH";
        case CRITICAL: return "CRITICAL";
    }
    return "LOW";
}

static std::string intList(const std::vector<int>& v) {
    std::string r = "[";
    for (size_t i = 0; i < v.size(); i++) {
        if (i) r += ",";
        r += jint(v[i]);
    }
    return r + "]";
}

static std::vector<std::string> splitWords(const std::string& s) {
    std::vector<std::string> w;
    std::istringstream is(s);
    std::string t;
    while (is >> t) w.push_back(t);
    return w;
}

// ---------------------------------------------------------------------
// Excess report: Arooj's generateExcessAccessReport prints one block per
// account. We read that printed text back to know WHICH targets were
// [OK] and which were [EXCESS ACCESS].
// ---------------------------------------------------------------------
struct ExcessDetail {
    std::vector<std::string> ok;
    std::vector<std::string> excess;
};

static void parseExcessText(const std::string& text, std::vector<ExcessDetail>& detail) {
    detail.assign(gEntities.size(), ExcessDetail());
    std::istringstream is(text);
    std::string line;
    int current = NOT_FOUND;
    while (std::getline(is, line)) {
        if (line.empty()) continue;
        if (line[0] != ' ') {
            std::vector<std::string> w = splitWords(line);
            if (!w.empty()) {
                int idx = NOT_FOUND;
                for (size_t i = 0; i < gEntities.size(); i++) {
                    if (gEntities[i].id == w[0]) idx = (int)i;
                }
                current = idx;
            }
            continue;
        }
        if (current == NOT_FOUND) continue;
        std::string okTag = "[OK] ";
        std::string exTag = "[EXCESS ACCESS] ";
        size_t p = line.find(okTag);
        if (p != std::string::npos) {
            detail[current].ok.push_back(splitWords(line.substr(p + okTag.size()))[0]);
            continue;
        }
        p = line.find(exTag);
        if (p != std::string::npos) {
            detail[current].excess.push_back(splitWords(line.substr(p + exTag.size()))[0]);
        }
    }
}

static std::string strList(const std::vector<std::string>& v) {
    std::string r = "[";
    for (size_t i = 0; i < v.size(); i++) {
        if (i) r += ",";
        r += jstr(v[i]);
    }
    return r + "]";
}

// Display helper only: the chain of hops from an account to one target
// (BFS with a parent array over permMatrix, same idea as Zark's BFS but
// aimed at a chosen target). Used to explain WHY a target is reachable.
static std::vector<int> chainTo(int start, int target) {
    std::vector<int> path;
    int n = (int)gEntities.size();
    int parent[MAX_ENTITIES];
    bool seen[MAX_ENTITIES];
    for (int i = 0; i < MAX_ENTITIES; i++) { parent[i] = NOT_FOUND; seen[i] = false; }
    std::vector<int> queue;
    queue.push_back(start);
    seen[start] = true;
    for (size_t head = 0; head < queue.size(); head++) {
        int u = queue[head];
        if (u == target) break;
        for (int v = 0; v < n; v++) {
            if (permMatrix[u][v] == 1 && !seen[v]) {
                seen[v] = true;
                parent[v] = u;
                queue.push_back(v);
            }
        }
    }
    if (!seen[target]) return path;
    std::vector<int> rev;
    for (int c = target; c != NOT_FOUND; c = parent[c]) rev.push_back(c);
    for (int i = (int)rev.size() - 1; i >= 0; i--) path.push_back(rev[i]);
    return path;
}

static std::string excessJson(const std::vector<int>& counts, const std::vector<ExcessDetail>& detail,
                              bool withChains) {
    std::string r = "[";
    bool first = true;
    for (size_t a = 0; a < gEntities.size(); a++) {
        if (gEntities[a].type != ACCOUNT) continue;
        if (!first) r += ",";
        first = false;
        r += "{\"idx\":" + jint((int)a) + ",\"id\":" + jstr(gEntities[a].id) +
             ",\"count\":" + jint(counts[a]) + ",\"ok\":" + strList(detail[a].ok) +
             ",\"excess\":" + strList(detail[a].excess);
        if (withChains) {
            r += ",\"chains\":{";
            bool f2 = true;
            for (int pass = 0; pass < 2; pass++) {
                const std::vector<std::string>& list = pass == 0 ? detail[a].ok : detail[a].excess;
                for (size_t k = 0; k < list.size(); k++) {
                    int t = findEntityIndex(gEntities, list[k]);
                    if (t == NOT_FOUND) continue;
                    if (!f2) r += ",";
                    f2 = false;
                    r += jstr(list[k]) + ":" + intList(chainTo((int)a, t));
                }
            }
            r += "}";
        }
        r += "}";
    }
    return r + "]";
}

// Attack path of every account (Zark's findAttackPath, silent mode).
static std::string pathsJson() {
    std::string r = "[";
    bool first = true;
    for (size_t a = 0; a < gEntities.size(); a++) {
        if (gEntities[a].type != ACCOUNT) continue;
        std::vector<int> path;
        bool found = findAttackPath(gEntities, (int)a, path, false);
        if (!first) r += ",";
        first = false;
        r += "{\"idx\":" + jint((int)a) + ",\"found\":" + jbool(found) + ",\"path\":" + intList(path) + "}";
    }
    return r + "]";
}

static std::string alertsJson(const std::vector<Alert>& alerts) {
    std::string r = "[";
    for (size_t i = 0; i < alerts.size(); i++) {
        if (i) r += ",";
        r += "{\"accountId\":" + jstr(alerts[i].accountId) + ",\"rule\":" + jstr(alerts[i].ruleName) +
             ",\"severity\":" + jstr(severityName(alerts[i].severity)) +
             ",\"minutes\":" + jint(alerts[i].minutes) + ",\"details\":" + jstr(alerts[i].details) + "}";
    }
    return r + "]";
}

static std::string riskJson(const std::vector<RiskRow>& rows) {
    std::string r = "[";
    for (size_t i = 0; i < rows.size(); i++) {
        if (i) r += ",";
        r += "{\"id\":" + jstr(rows[i].id) + ",\"name\":" + jstr(rows[i].name) +
             ",\"excess\":" + jint(rows[i].excess) + ",\"alertPoints\":" + jint(rows[i].alertPoints) +
             ",\"score\":" + jint(rows[i].score) + "}";
    }
    return r + "]";
}

static std::string readFileText(const std::string& name) {
    std::ifstream f(name.c_str());
    if (!f.is_open()) return "";
    std::ostringstream ss;
    ss << f.rdbuf();
    return ss.str();
}

// ---------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------
static std::string cmdLoad() {
    Capture cap;
    gLoaded = loadData(gEntities, gPerms, gNeeds, gEvents, gRules, "data");
    return "{\"ok\":" + jbool(gLoaded) + ",\"console\":" + jstr(cap.text()) + "}";
}

// Everything the dashboard needs, produced by the team's functions.
static std::string cmdSnapshot() {
    std::string r = "{\"ok\":true";

    r += ",\"entities\":[";
    for (size_t i = 0; i < gEntities.size(); i++) {
        if (i) r += ",";
        r += "{\"idx\":" + jint((int)i) + ",\"id\":" + jstr(gEntities[i].id) + ",\"name\":" +
             jstr(gEntities[i].name) + ",\"type\":" + jstr(typeName(gEntities[i].type)) +
             ",\"protected\":" + jbool(gEntities[i].isProtected) + "}";
    }
    r += "],\"permissions\":[";
    for (size_t i = 0; i < gPerms.size(); i++) {
        if (i) r += ",";
        r += "{\"from\":" + jint(gPerms[i].fromIdx) + ",\"to\":" + jint(gPerms[i].toIdx) +
             ",\"type\":" + jstr(permName(gPerms[i].type)) + "}";
    }
    r += "],\"needs\":[";
    for (size_t i = 0; i < gNeeds.size(); i++) {
        if (i) r += ",";
        r += "{\"account\":" + jint(gNeeds[i].accountIdx) + ",\"target\":" + jint(gNeeds[i].targetIdx) + "}";
    }
    r += "],\"events\":[";
    for (size_t i = 0; i < gEvents.size(); i++) {
        if (i) r += ",";
        r += "{\"minutes\":" + jint(gEvents[i].minutes) + ",\"time\":" + jstr(gEvents[i].timeStr) +
             ",\"account\":" + jint(gEvents[i].accountIdx) + ",\"action\":" + jstr(actionName(gEvents[i].action)) +
             ",\"target\":" + jint(gEvents[i].targetIdx) + ",\"result\":" +
             jstr(gEvents[i].result == DENIED ? "DENIED" : "ALLOWED") + "}";
    }
    r += "],\"rules\":[";
    for (size_t i = 0; i < gRules.size(); i++) {
        if (i) r += ",";
        r += "{\"name\":" + jstr(gRules[i].name) + ",\"param1\":" + jint(gRules[i].param1) +
             ",\"param2\":" + jint(gRules[i].param2) + "}";
    }
    r += "]";

    // Zark: attack paths
    std::string pathConsole;
    {
        Capture cap;
        for (size_t a = 0; a < gEntities.size(); a++) {
            std::vector<int> p;
            if (gEntities[a].type == ACCOUNT) findAttackPath(gEntities, (int)a, p, true);
        }
        pathConsole = cap.text();
    }
    r += ",\"paths\":" + pathsJson();

    // Arooj: excess access
    std::vector<int> excessCount;
    std::string excessConsole;
    {
        Capture cap;
        generateExcessAccessReport(gEntities, gNeeds, excessCount, true);
        excessConsole = cap.text();
    }
    std::vector<ExcessDetail> detail;
    parseExcessText(excessConsole, detail);
    r += ",\"excess\":" + excessJson(excessCount, detail, true);

    // Amna: detection, insertion sort, heatmap
    std::vector<Alert> alerts;
    detectSuspiciousActivity(gEntities, gEvents, gRules, alerts);
    sortAlerts(alerts);
    r += ",\"alerts\":" + alertsJson(alerts);
    std::string alertConsole;
    {
        Capture cap;
        printAlerts(alerts, std::cout);
        alertConsole = cap.text();
    }
    int grid[HEATMAP_BLOCKS][HEATMAP_ACTIONS];
    buildHeatmap(gEvents, grid);
    r += ",\"heatmap\":[";
    for (int b = 0; b < HEATMAP_BLOCKS; b++) {
        if (b) r += ",";
        r += "[";
        for (int c = 0; c < HEATMAP_ACTIONS; c++) {
            if (c) r += ",";
            r += jint(grid[b][c]);
        }
        r += "]";
    }
    r += "]";
    std::string heatConsole;
    {
        Capture cap;
        printHeatmap(gEvents);
        heatConsole = cap.text();
    }

    // Umaima: risk rows and watchlist
    std::vector<RiskRow> rows;
    buildRiskRows(gEntities, excessCount, alerts, rows);
    std::vector<RiskRow> watchlist;
    buildWatchlist(rows, watchlist);
    r += ",\"risk\":" + riskJson(rows) + ",\"watchlist\":" + riskJson(watchlist);
    std::string riskConsole;
    {
        Capture cap("-\n");      // answer "-" to the binary search prompt
        rankRiskAndWatchlist(gEntities, excessCount, alerts);
        riskConsole = cap.text();
    }

    r += ",\"console\":{\"paths\":" + jstr(pathConsole) + ",\"excess\":" + jstr(excessConsole) +
         ",\"alerts\":" + jstr(alertConsole) + ",\"heatmap\":" + jstr(heatConsole) +
         ",\"risk\":" + jstr(riskConsole) + "}";
    return r + "}";
}

static std::string cmdPerms(const std::string& who) {
    Capture cap;
    printEntityPermissions(gEntities, who);
    return "{\"ok\":true,\"idx\":" + jint(findEntityIndex(gEntities, who)) + ",\"console\":" + jstr(cap.text()) + "}";
}

static std::string cmdPath(const std::string& who) {
    int idx = findEntityIndex(gEntities, who);
    if (idx == NOT_FOUND) {
        return "{\"ok\":false,\"error\":" + jstr("Entity '" + who + "' not found.") + "}";
    }
    std::vector<int> path;
    bool found;
    std::string text;
    {
        Capture cap;
        found = findAttackPath(gEntities, idx, path, true);
        text = cap.text();
    }
    return "{\"ok\":true,\"idx\":" + jint(idx) + ",\"isAccount\":" + jbool(gEntities[idx].type == ACCOUNT) +
           ",\"found\":" + jbool(found) + ",\"path\":" + intList(path) + ",\"console\":" + jstr(text) + "}";
}

// What-if: runs Arooj's whatIfSimulation (its console output is returned
// as-is), and also collects the before/after state in JSON with the same
// functions it uses: generateExcessAccessReport and findAttackPath.
static std::string cmdWhatIf(const std::string& from, const std::string& to) {
    int u = findEntityIndex(gEntities, from);
    int v = findEntityIndex(gEntities, to);
    if (u == NOT_FOUND || v == NOT_FOUND) {
        return "{\"ok\":false,\"error\":" + jstr("Entity '" + (u == NOT_FOUND ? from : to) + "' not found.") + "}";
    }
    if (permMatrix[u][v] != 1) {
        return "{\"ok\":false,\"error\":" + jstr("There is no direct permission from " + gEntities[u].id +
               " to " + gEntities[v].id + ".") + "}";
    }

    std::string simConsole;
    {
        Capture cap(gEntities[u].id + "\n" + gEntities[v].id + "\n");
        whatIfSimulation(gEntities, gNeeds);
        simConsole = cap.text();
    }
    bool restored = permMatrix[u][v] == 1;

    std::vector<int> before;
    std::vector<ExcessDetail> detBefore;
    {
        Capture cap;
        generateExcessAccessReport(gEntities, gNeeds, before, true);
        parseExcessText(cap.text(), detBefore);
    }
    std::string pathsBefore = pathsJson();

    int original = permMatrix[u][v];
    permMatrix[u][v] = 0;
    std::vector<int> after;
    std::vector<ExcessDetail> detAfter;
    {
        Capture cap;
        generateExcessAccessReport(gEntities, gNeeds, after, true);
        parseExcessText(cap.text(), detAfter);
    }
    std::string pathsAfter = pathsJson();
    std::string excessAfter = excessJson(after, detAfter, false);
    permMatrix[u][v] = original;                     // always restore

    return "{\"ok\":true,\"from\":" + jint(u) + ",\"to\":" + jint(v) + ",\"restored\":" +
           jbool(restored && permMatrix[u][v] == 1) +
           ",\"before\":{\"excess\":" + excessJson(before, detBefore, false) + ",\"paths\":" + pathsBefore +
           "},\"after\":{\"excess\":" + excessAfter + ",\"paths\":" + pathsAfter +
           "},\"console\":" + jstr(simConsole) + "}";
}

// Binary search on the watchlist (Umaima's binarySearchWatchlist).
static std::string cmdSearch(const std::string& who) {
    int idx = findEntityIndex(gEntities, who);
    if (idx == NOT_FOUND || gEntities[idx].type != ACCOUNT) {
        return "{\"ok\":false,\"error\":" + jstr("'" + who + "' is not a known account.") + "}";
    }
    std::vector<int> excessCount;
    generateExcessAccessReport(gEntities, gNeeds, excessCount, false);
    std::vector<Alert> alerts;
    detectSuspiciousActivity(gEntities, gEvents, gRules, alerts);
    sortAlerts(alerts);
    std::vector<RiskRow> rows;
    buildRiskRows(gEntities, excessCount, alerts, rows);
    std::vector<RiskRow> watchlist;
    buildWatchlist(rows, watchlist);

    std::vector<SearchStep> steps;
    int pos = binarySearchWatchlist(watchlist, gEntities[idx].id, steps);

    std::string r = "{\"ok\":true,\"id\":" + jstr(gEntities[idx].id) + ",\"position\":" + jint(pos) +
                    ",\"watchlist\":" + riskJson(watchlist) + ",\"steps\":[";
    for (size_t i = 0; i < steps.size(); i++) {
        if (i) r += ",";
        r += "{\"low\":" + jint(steps[i].low) + ",\"high\":" + jint(steps[i].high) + ",\"mid\":" +
             jint(steps[i].mid) + ",\"midId\":" + jstr(steps[i].midId) + ",\"result\":" +
             jint(steps[i].result) + "}";
    }
    return r + "]}";
}

// Runs rankRiskAndWatchlist and exportReport, then returns the files
// they wrote (watchlist.txt and findings_report.txt).
static std::string cmdReport() {
    std::vector<int> excessCount;
    generateExcessAccessReport(gEntities, gNeeds, excessCount, false);
    std::vector<Alert> alerts;
    detectSuspiciousActivity(gEntities, gEvents, gRules, alerts);
    sortAlerts(alerts);
    std::string text;
    {
        Capture cap("-\n");
        rankRiskAndWatchlist(gEntities, excessCount, alerts);
        exportReport(gEntities, gNeeds, excessCount, alerts);
        text = cap.text();
    }
    return "{\"ok\":true,\"report\":" + jstr(readFileText("findings_report.txt")) + ",\"watchlist\":" +
           jstr(readFileText("watchlist.txt")) + ",\"console\":" + jstr(text) + "}";
}

// ---------------------------------------------------------------------
// Live attack simulation (attack_sim.cpp). Returns the attack steps, the
// alerts and risk table before and after, and which alerts are new.
// ---------------------------------------------------------------------
static std::string cmdAttack(const std::string& who, const std::string& when) {
    int a = findEntityIndex(gEntities, who);
    if (a == NOT_FOUND) {
        return "{\"ok\":false,\"error\":" + jstr("Entity '" + who + "' not found.") + "}";
    }
    if (gEntities[a].type != ACCOUNT) {
        return "{\"ok\":false,\"error\":" + jstr(gEntities[a].id + " is not an ACCOUNT. Only accounts can be attackers.") + "}";
    }
    int start = timeToMinutes(when);
    std::vector<AttackStep> steps;
    std::vector<int> path;
    if (!buildAttackScenario(gEntities, a, start, steps, path)) {
        return "{\"ok\":false,\"error\":" + jstr("Invalid time '" + when + "'. Use HH:MM between 00:00 and 23:43.") + "}";
    }

    std::string console;
    {
        Capture cap(gEntities[a].id + "\n" + when + "\n");
        simulateAttack(gEntities, gNeeds, gEvents, gRules);
        console = cap.text();
    }

    std::vector<int> excessCount;
    generateExcessAccessReport(gEntities, gNeeds, excessCount, false);

    std::vector<Alert> before;
    detectSuspiciousActivity(gEntities, gEvents, gRules, before);
    sortAlerts(before);
    std::vector<RiskRow> rowsBefore;
    buildRiskRows(gEntities, excessCount, before, rowsBefore);

    std::vector<Event> merged;
    mergeAttackEvents(gEvents, steps, merged);
    std::vector<Alert> after;
    detectSuspiciousActivity(gEntities, merged, gRules, after);
    sortAlerts(after);
    std::vector<RiskRow> rowsAfter;
    buildRiskRows(gEntities, excessCount, after, rowsAfter);

    std::vector<int> fresh;
    for (size_t i = 0; i < after.size(); i++) {
        bool seen = false;
        for (size_t j = 0; j < before.size() && !seen; j++) {
            seen = before[j].accountId == after[i].accountId && before[j].ruleName == after[i].ruleName &&
                   before[j].minutes == after[i].minutes;
        }
        if (!seen) fresh.push_back((int)i);
    }

    std::string r = "{\"ok\":true,\"attacker\":" + jint(a) + ",\"start\":" + jint(start) +
                    ",\"path\":" + intList(path) + ",\"steps\":[";
    for (size_t i = 0; i < steps.size(); i++) {
        if (i) r += ",";
        const Event& e = steps[i].ev;
        r += "{\"minutes\":" + jint(e.minutes) + ",\"time\":" + jstr(e.timeStr) + ",\"account\":" +
             jint(e.accountIdx) + ",\"action\":" + jstr(actionName(e.action)) + ",\"target\":" +
             jint(e.targetIdx) + ",\"result\":" + jstr(e.result == DENIED ? "DENIED" : "ALLOWED") +
             ",\"stage\":" + jstr(steps[i].stage) + ",\"note\":" + jstr(steps[i].note) + "}";
    }
    r += "],\"before\":{\"alerts\":" + alertsJson(before) + ",\"risk\":" + riskJson(rowsBefore) + "}";
    r += ",\"after\":{\"alerts\":" + alertsJson(after) + ",\"risk\":" + riskJson(rowsAfter) + "}";
    r += ",\"newAlerts\":" + intList(fresh) + ",\"console\":" + jstr(console) + "}";
    return r;
}

// ---------------------------------------------------------------------
// CLI mode: runs the real text menu (cli_menu.cpp, the same code as
// ./bluorb). The website sends every line typed so far; the menu is run
// from the start with those lines as std::cin. Each line is echoed into
// the output like a real terminal, and the output is cut at the point
// where the program asks for the next line that has not been typed yet.
// ---------------------------------------------------------------------
class ReplayInput : public std::streambuf {
public:
    ReplayInput(const std::vector<std::string>& lines, std::ostringstream& echo)
        : lines_(lines), next_(0), echo_(echo), waiting_(false), cut_(0) {}
    bool waiting() const { return waiting_; }
    size_t cut() const { return cut_; }

protected:
    int underflow() {
        if (gptr() < egptr()) return traits_type::to_int_type(*gptr());
        if (next_ >= lines_.size()) {
            if (!waiting_) {
                waiting_ = true;
                cut_ = echo_.str().size();
            }
            return traits_type::eof();
        }
        cur_ = lines_[next_++] + "\n";
        echo_ << cur_;
        setg(&cur_[0], &cur_[0], &cur_[0] + cur_.size());
        return traits_type::to_int_type(*gptr());
    }

private:
    std::vector<std::string> lines_;
    size_t next_;
    std::ostringstream& echo_;
    std::string cur_;
    bool waiting_;
    size_t cut_;
};

static std::string cmdCli(const std::string& typed) {
    std::vector<std::string> lines;
    std::string line;
    std::istringstream is(typed);
    while (std::getline(is, line)) {
        if (!line.empty() && line[line.size() - 1] == '\r') line.erase(line.size() - 1);
        lines.push_back(line);
    }

    std::ostringstream out;
    ReplayInput input(lines, out);
    std::streambuf* oldOut = std::cout.rdbuf(out.rdbuf());
    std::streambuf* oldIn = std::cin.rdbuf(&input);
    std::cin.clear();

    // the same steps as main.cpp
    std::vector<Entity> entities;
    std::vector<Permission> perms;
    std::vector<Need> needs;
    std::vector<Event> events;
    std::vector<Rule> rules;
    std::cout << "Loading data from data/ ..." << std::endl;
    bool ok = loadData(entities, perms, needs, events, rules);
    if (!ok) {
        std::cout << "Could not load the data files." << std::endl;
    } else {
        std::cout << std::endl;
        runMenu(entities, perms, needs, events, rules);
    }

    std::cout.rdbuf(oldOut);
    std::cin.rdbuf(oldIn);
    std::cin.clear();

    // loadData above re-filled permMatrix from the same files, so the
    // website's shared data stays identical.
    std::string text = out.str();
    bool exited = !input.waiting();
    if (!exited) text = text.substr(0, input.cut());
    return "{\"ok\":true,\"exited\":" + jbool(exited) + ",\"output\":" + jstr(text) + "}";
}

// ---------------------------------------------------------------------
// Exported C interface
// ---------------------------------------------------------------------
extern "C" {

EXPORT("bo_alloc") char* bo_alloc(int size) { return new char[size + 1]; }
EXPORT("bo_free") void bo_free(char* p) { delete[] p; }
EXPORT("bo_result_len") int bo_result_len() { return (int)gResult.size(); }

EXPORT("bo_call") const char* bo_call(const char* request) {
    std::vector<std::string> w = splitWords(request ? request : "");
    std::string cmd = w.empty() ? "" : w[0];

    if (cmd == "load") gResult = cmdLoad();
    else if (cmd == "cli" && gLoaded) {
        std::string req(request);
        size_t nl = req.find('\n');
        gResult = cmdCli(nl == std::string::npos ? "" : req.substr(nl + 1));
    }
    else if (!gLoaded) gResult = "{\"ok\":false,\"error\":\"Data is not loaded.\"}";
    else if (cmd == "snapshot") gResult = cmdSnapshot();
    else if (cmd == "perms" && w.size() == 2) gResult = cmdPerms(w[1]);
    else if (cmd == "path" && w.size() == 2) gResult = cmdPath(w[1]);
    else if (cmd == "whatif" && w.size() == 3) gResult = cmdWhatIf(w[1], w[2]);
    else if (cmd == "search" && w.size() == 2) gResult = cmdSearch(w[1]);
    else if (cmd == "report") gResult = cmdReport();
    else if (cmd == "attack" && w.size() == 3) gResult = cmdAttack(w[1], w[2]);
    else gResult = "{\"ok\":false,\"error\":" + jstr("Unknown command: " + cmd) + "}";
    return gResult.c_str();
}

}
