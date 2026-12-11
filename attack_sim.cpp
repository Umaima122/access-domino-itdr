#include "itdr.h"
#include <iostream>
#include <string>

// =====================================================================
// attack_sim.cpp: Live attack simulation (Umaima)
//
// Plays a realistic intrusion by one account so the presentation can
// show the detection engine catching it "live":
//
//   1. INITIAL ACCESS   password guessing: 3 denied logins, then success
//   2. DISCOVERY        the attacker reads every group on its BFS path
//   3. PRIV. ESCALATION adds itself to a group and grants itself access
//   4. ACTION ON TARGET runs a process on (or exfiltrates) the protected
//                       target at the end of the path
//
// The route comes from Zark's findAttackPath. The new events are merged
// into a COPY of the real events, then Amna's detectSuspiciousActivity,
// Arooj's excess counts and buildRiskRows are run again to show which
// alerts fire and how much the risk score jumps. data/events.txt is
// never changed.
// =====================================================================

// minutes from midnight -> "HH:MM"
static std::string simTime(int minutes) {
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

static const char* simActionName(ActionType a) {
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

static const char* simSeverityName(Severity s) {
    switch (s) {
        case LOW: return "LOW";
        case MEDIUM: return "MEDIUM";
        case HIGH: return "HIGH";
        case CRITICAL: return "CRITICAL";
    }
    return "LOW";
}

// Adds one attacker action to the scenario.
static void addStep(const std::vector<Entity>& entities, int attacker, int minutes, ActionType action,
                    int target, ResultType result, const std::string& stage, const std::string& note,
                    std::vector<AttackStep>& steps) {
    AttackStep s;
    s.ev.minutes = minutes;
    s.ev.timeStr = simTime(minutes);
    s.ev.accountId = entities[attacker].id;
    s.ev.action = action;
    s.ev.targetId = entities[target].id;
    s.ev.result = result;
    s.ev.accountIdx = attacker;
    s.ev.targetIdx = target;
    s.stage = stage;
    s.note = note;
    steps.push_back(s);
}

bool buildAttackScenario(const std::vector<Entity>& entities, int attackerIdx, int startMinutes,
                         std::vector<AttackStep>& steps, std::vector<int>& pathOut) {
    steps.clear();
    pathOut.clear();
    if (attackerIdx < 0 || attackerIdx >= (int)entities.size()) return false;
    if (entities[attackerIdx].type != ACCOUNT) return false;
    // the whole scenario takes 16 minutes and must stay inside one day
    if (startMinutes < 0 || startMinutes > 23 * 60 + 43) return false;

    // Login target: the first endpoint that is not protected (an ordinary
    // laptop). If there is none, the first endpoint of any kind.
    int loginTarget = NOT_FOUND;
    for (size_t i = 0; i < entities.size() && loginTarget == NOT_FOUND; i++) {
        if (entities[i].type == ENDPOINT && !entities[i].isProtected) loginTarget = (int)i;
    }
    for (size_t i = 0; i < entities.size() && loginTarget == NOT_FOUND; i++) {
        if (entities[i].type == ENDPOINT) loginTarget = (int)i;
    }
    if (loginTarget == NOT_FOUND) loginTarget = attackerIdx;

    int t = startMinutes;
    int a = attackerIdx;

    // Stage 1: password guessing on a normal laptop
    addStep(entities, a, t + 0, LOGIN, loginTarget, DENIED, "INITIAL ACCESS", "password guess 1 fails", steps);
    addStep(entities, a, t + 1, LOGIN, loginTarget, DENIED, "INITIAL ACCESS", "password guess 2 fails", steps);
    addStep(entities, a, t + 2, LOGIN, loginTarget, DENIED, "INITIAL ACCESS", "password guess 3 fails", steps);
    addStep(entities, a, t + 3, LOGIN, loginTarget, ALLOWED, "INITIAL ACCESS",
            "stolen password works, attacker is in", steps);

    bool found = findAttackPath(entities, a, pathOut, false);
    if (!found) {
        // No route to any protected target: the attacker can only look around.
        addStep(entities, a, t + 4, READ_ACT, loginTarget, ALLOWED, "DISCOVERY",
                "looks for a way up, but no permission chain leads to a protected target", steps);
        return true;
    }

    // Stage 2: walk every group / hop in the middle of the BFS path
    int minute = t + 4;
    for (size_t p = 1; p + 1 < pathOut.size(); p++) {
        addStep(entities, a, minute, READ_ACT, pathOut[p], ALLOWED, "DISCOVERY",
                "explores " + entities[pathOut[p]].name + " (hop " + std::to_string(p) + " of the route)", steps);
        minute++;
    }

    // Stage 3: tamper with permissions. Use the last group on the path
    // (the one that holds the protected target).
    int target = pathOut[pathOut.size() - 1];
    int lastHop = pathOut.size() >= 3 ? pathOut[pathOut.size() - 2] : target;
    minute = t + 10;
    addStep(entities, a, minute, ADD_MEMBER, lastHop, ALLOWED, "PRIVILEGE ESCALATION",
            "adds itself directly to " + entities[lastHop].name + " for persistence", steps);
    addStep(entities, a, minute + 1, GRANT, target, ALLOWED, "PRIVILEGE ESCALATION",
            "grants itself full rights on " + entities[target].name, steps);

    // Stage 4: hit the crown jewel
    minute = t + 14;
    if (entities[target].type == ENDPOINT) {
        addStep(entities, a, minute, PROCESS_EXEC, target, ALLOWED, "ACTION ON TARGET",
                "runs a remote tool on " + entities[target].name + " (EDR telemetry)", steps);
        addStep(entities, a, minute + 1, EDIT_ACT, target, ALLOWED, "ACTION ON TARGET",
                "changes settings on " + entities[target].name, steps);
    } else {
        addStep(entities, a, minute, READ_ACT, target, ALLOWED, "ACTION ON TARGET",
                "reads " + entities[target].name, steps);
        addStep(entities, a, minute + 1, EDIT_ACT, target, ALLOWED, "ACTION ON TARGET",
                "copies data out of " + entities[target].name, steps);
    }
    return true;
}

void mergeAttackEvents(const std::vector<Event>& events, const std::vector<AttackStep>& steps,
                       std::vector<Event>& merged) {
    merged = events;
    for (size_t i = 0; i < steps.size(); i++) {
        merged.push_back(steps[i].ev);
    }
    // custom insertion sort by time (stable: equal times keep their order)
    for (size_t i = 1; i < merged.size(); i++) {
        Event key = merged[i];
        int j = (int)i - 1;
        while (j >= 0 && merged[j].minutes > key.minutes) {
            merged[j + 1] = merged[j];
            j--;
        }
        merged[j + 1] = key;
    }
}

// True if 'alerts' already contains an alert with the same account, rule and time.
static bool simHasAlert(const std::vector<Alert>& alerts, const Alert& x) {
    for (size_t i = 0; i < alerts.size(); i++) {
        if (alerts[i].accountId == x.accountId && alerts[i].ruleName == x.ruleName &&
            alerts[i].minutes == x.minutes) {
            return true;
        }
    }
    return false;
}

// Score of one account from a list of risk rows (0 if it is missing).
static int simScoreOf(const std::vector<RiskRow>& rows, const std::string& id) {
    for (size_t i = 0; i < rows.size(); i++) {
        if (rows[i].id == id) return rows[i].score;
    }
    return 0;
}

static int simRankOf(const std::vector<RiskRow>& rows, const std::string& id) {
    for (size_t i = 0; i < rows.size(); i++) {
        if (rows[i].id == id) return (int)i + 1;
    }
    return 0;
}

void simulateAttack(const std::vector<Entity>& entities, const std::vector<Need>& needs,
                    const std::vector<Event>& events, const std::vector<Rule>& rules) {
    std::string who;
    std::cout << "Attacker account (id or name, e.g. alice): ";
    if (!(std::cin >> who)) {
        if (!std::cin.eof()) {
            std::cin.clear();
            std::cin.ignore(10000, '\n');
        }
        std::cout << "Invalid input. Simulation cancelled." << std::endl;
        return;
    }
    int a = findEntityIndex(entities, who);
    if (a == NOT_FOUND) {
        std::cout << "Entity '" << who << "' not found. Simulation cancelled." << std::endl;
        return;
    }
    if (entities[a].type != ACCOUNT) {
        std::cout << entities[a].id << " is not an ACCOUNT. Only accounts can be attackers." << std::endl;
        return;
    }

    std::string when;
    std::cout << "Start time HH:MM (e.g. 03:00 at night, 14:00 in the day): ";
    if (!(std::cin >> when)) {
        if (!std::cin.eof()) {
            std::cin.clear();
            std::cin.ignore(10000, '\n');
        }
        std::cout << "Invalid input. Simulation cancelled." << std::endl;
        return;
    }
    int start = timeToMinutes(when);
    if (start < 0 || start > 23 * 60 + 43) {
        std::cout << "Invalid time '" << when << "'. Use HH:MM between 00:00 and 23:43." << std::endl;
        return;
    }

    std::vector<AttackStep> steps;
    std::vector<int> path;
    buildAttackScenario(entities, a, start, steps, path);

    std::cout << std::endl << "=== LIVE ATTACK SIMULATION ===" << std::endl;
    std::cout << "Attacker: " << entities[a].id << " (" << entities[a].name << "), start "
              << simTime(start) << std::endl;
    if (path.empty()) {
        std::cout << "Route (BFS): none. No protected target is reachable from this account." << std::endl;
    } else {
        std::cout << "Route (BFS): ";
        for (size_t i = 0; i < path.size(); i++) {
            if (i) std::cout << " -> ";
            std::cout << entities[path[i]].id << " (" << entities[path[i]].name << ")";
        }
        std::cout << std::endl;
    }
    std::cout << std::endl;

    std::string lastStage;
    for (size_t i = 0; i < steps.size(); i++) {
        if (steps[i].stage != lastStage) {
            std::cout << "-- " << steps[i].stage << " --" << std::endl;
            lastStage = steps[i].stage;
        }
        std::cout << " [" << steps[i].ev.timeStr << "] " << simActionName(steps[i].ev.action) << " "
                  << steps[i].ev.targetId << " " << (steps[i].ev.result == DENIED ? "DENIED " : "ALLOWED")
                  << "  " << steps[i].note << std::endl;
    }

    // Detection and risk BEFORE the attack (real events only)
    std::vector<int> excessCount;
    generateExcessAccessReport(entities, needs, excessCount, false);
    std::vector<Alert> before;
    detectSuspiciousActivity(entities, events, rules, before);
    sortAlerts(before);
    std::vector<RiskRow> rowsBefore;
    buildRiskRows(entities, excessCount, before, rowsBefore);

    // Detection and risk AFTER the attack (real + simulated events)
    std::vector<Event> merged;
    mergeAttackEvents(events, steps, merged);
    std::vector<Alert> after;
    detectSuspiciousActivity(entities, merged, rules, after);
    sortAlerts(after);
    std::vector<RiskRow> rowsAfter;
    buildRiskRows(entities, excessCount, after, rowsAfter);

    std::vector<Alert> fresh;
    for (size_t i = 0; i < after.size(); i++) {
        if (!simHasAlert(before, after[i])) fresh.push_back(after[i]);
    }

    std::cout << std::endl << "-- DETECTION ENGINE RE-RUN on " << events.size() << " real + " << steps.size()
              << " attack events --" << std::endl;
    if (fresh.empty()) {
        std::cout << "No new alerts. The attack was not detected by the current rules." << std::endl;
    } else {
        std::cout << fresh.size() << " new alert(s) raised by the attack:" << std::endl;
        printAlerts(fresh, std::cout);

        // first detection = earliest new alert
        int first = 0;
        for (size_t i = 1; i < fresh.size(); i++) {
            if (fresh[i].minutes < fresh[first].minutes) first = (int)i;
        }
        std::cout << "First detection at " << simTime(fresh[first].minutes) << " ("
                  << fresh[first].ruleName << ", " << simSeverityName(fresh[first].severity) << "), "
                  << (fresh[first].minutes - start) << " minute(s) after the attack started." << std::endl;
    }

    std::string id = entities[a].id;
    int sb = simScoreOf(rowsBefore, id);
    int sa = simScoreOf(rowsAfter, id);
    std::cout << std::endl << "Risk score of " << id << " (" << entities[a].name << "): " << sb << " -> " << sa
              << "  (rank " << simRankOf(rowsBefore, id) << " -> " << simRankOf(rowsAfter, id) << ")" << std::endl;
    std::cout << "Watchlist: " << (sb >= WATCHLIST_THRESHOLD ? "YES" : "NO") << " -> "
              << (sa >= WATCHLIST_THRESHOLD ? "YES" : "NO") << std::endl;
    std::cout << "Total alerts: " << before.size() << " -> " << after.size() << std::endl;
    if (path.empty()) {
        std::cout << "Result: CONTAINED. Least privilege stopped the attacker after the login." << std::endl;
    } else {
        std::cout << "Result: the attacker reached " << entities[path[path.size() - 1]].id << " ("
                  << entities[path[path.size() - 1]].name << "). Fix: remove the over-broad permission "
                  << "on the route (try option 4, What-if)." << std::endl;
    }
    std::cout << "Simulated events were NOT written to data/events.txt. The real data is unchanged."
              << std::endl;
}
