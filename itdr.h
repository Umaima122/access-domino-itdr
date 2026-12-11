// itdr.h - Shared contract for the BluOrb ITDR & EDR project (CS-111)
// RULE: nobody edits this file without telling the Team Lead (Umaima).
#ifndef ITDR_H
#define ITDR_H

#include <ostream>
#include <string>
#include <vector>

// ---------------------------------------------------------------
// Constants
// ---------------------------------------------------------------
const int MAX_ENTITIES = 50;
const int NOT_FOUND = -1;
const int WATCHLIST_THRESHOLD = 10;

// ---------------------------------------------------------------
// Enums
// ---------------------------------------------------------------
enum EntityType { ACCOUNT, GROUP, RESOURCE, ENDPOINT, UNKNOWN_ENTITY };
enum PermType { READ, EDIT, MEMBER_OF, CONTROLS, CONTAINS, UNKNOWN_PERM };
enum ActionType { LOGIN, READ_ACT, EDIT_ACT, ADD_MEMBER, GRANT, PROCESS_EXEC, UNKNOWN_ACTION };
enum ResultType { ALLOWED, DENIED, UNKNOWN_RESULT };
enum Severity { LOW, MEDIUM, HIGH, CRITICAL };   // LOW=0 ... CRITICAL=3

// ---------------------------------------------------------------
// Structs
// ---------------------------------------------------------------
// One node of the graph. Its position in the entities vector is its
// index in permMatrix.
struct Entity {
    std::string id;        // e.g. "A01"
    std::string name;      // e.g. "alice"
    EntityType type;
    bool isProtected;      // true for crown-jewel resources / endpoints
};

// One directed edge: fromIdx -> toIdx (the matrix cell is set to 1)
struct Permission {
    std::string fromId;
    std::string toId;
    PermType type;
    int fromIdx;           // index in entities
    int toIdx;             // index in entities
};

// "This account legitimately needs this target"
struct Need {
    std::string accountId;
    std::string targetId;
    int accountIdx;
    int targetIdx;
};

// One log line. The loader returns events sorted by minutes ascending.
struct Event {
    int minutes;           // minutes from midnight, 02:10 -> 130
    std::string timeStr;   // original "HH:MM"
    std::string accountId;
    ActionType action;
    std::string targetId;
    ResultType result;
    int accountIdx;
    int targetIdx;
};

// Detection rule loaded from rules.txt.
// param1 / param2 meaning per rule (see data/rules.txt header):
//   REPEATED_DENIALS : param1 = n denials,   param2 = window in minutes
//   OFF_HOURS        : param1 = start hour,  param2 = end hour (allowed hours)
//   PERM_TAMPERING   : param1 = n attempts,  param2 = window in minutes
//   PATH_PROBING     : param1, param2 unused (0)
//   BURST            : param1 = n events,    param2 = window in minutes
//   UNAUTHORIZED_PROCESS : param1, param2 unused (0)
struct Rule {
    std::string name;
    int param1;
    int param2;
};

struct Alert {
    std::string accountId;
    std::string ruleName;
    Severity severity;
    int minutes;           // time of the triggering event
    std::string details;   // short human readable explanation
};

// ---------------------------------------------------------------
// Global graph matrix. permMatrix[u][v] == 1 means entity u has an
// edge to entity v. DEFINED once in loader.cpp, shared via extern.
// ---------------------------------------------------------------
extern int permMatrix[MAX_ENTITIES][MAX_ENTITIES];

// ---------------------------------------------------------------
// Moiz - loader.cpp
// ---------------------------------------------------------------
EntityType parseEntityType(const std::string& s);
PermType parsePermType(const std::string& s);
ActionType parseActionType(const std::string& s);
ResultType parseResultType(const std::string& s);
int timeToMinutes(const std::string& timeStr);   // returns -1 if invalid
bool loadData(std::vector<Entity>& entities,
              std::vector<Permission>& perms,
              std::vector<Need>& needs,
              std::vector<Event>& events,
              std::vector<Rule>& rules,
              const std::string& dataDir = "data");

// ---------------------------------------------------------------
// Zark - graph_search.cpp
// ---------------------------------------------------------------
int findEntityIndex(const std::vector<Entity>& entities, const std::string& idOrName);
void printEntityPermissions(const std::vector<Entity>& entities, const std::string& idOrName);
// BFS from startIdx (an ACCOUNT) to the nearest protected target.
// Fills pathOut with entity indices start..target. Returns false if none.
bool findAttackPath(const std::vector<Entity>& entities, int startIdx,
                    std::vector<int>& pathOut, bool printIt);

// ---------------------------------------------------------------
// Arooj - excess_access.cpp
// ---------------------------------------------------------------
// excessCount gets one number per entity index (0 for non-accounts).
void generateExcessAccessReport(const std::vector<Entity>& entities,
                                const std::vector<Need>& needs,
                                std::vector<int>& excessCount, bool printIt);
void whatIfSimulation(const std::vector<Entity>& entities, const std::vector<Need>& needs);

// ---------------------------------------------------------------
// Amna - detect.cpp
// ---------------------------------------------------------------
void detectSuspiciousActivity(const std::vector<Entity>& entities,
                              const std::vector<Event>& events,
                              const std::vector<Rule>& rules,
                              std::vector<Alert>& alerts);
void sortAlerts(std::vector<Alert>& alerts);     // custom insertion sort
void printHeatmap(const std::vector<Event>& events);
// Heatmap grid: rows = 4-hour blocks (00-03, 04-07, ... 20-23),
// columns = ActionType (LOGIN .. PROCESS_EXEC). printHeatmap uses it.
const int HEATMAP_BLOCKS = 6;
const int HEATMAP_ACTIONS = 6;
void buildHeatmap(const std::vector<Event>& events, int grid[HEATMAP_BLOCKS][HEATMAP_ACTIONS]);

// ---------------------------------------------------------------
// Umaima - risk_report.cpp / main.cpp
// ---------------------------------------------------------------
// One row of the risk table.
struct RiskRow {
    std::string id;
    std::string name;
    int excess;
    int alertPoints;
    int score;            // excess * 5 + alertPoints
};

// One comparison made by the watchlist binary search.
struct SearchStep {
    int low;
    int high;
    int mid;
    std::string midId;
    int result;           // 0 = found, -1 = go left, 1 = go right
};

// Risk rows for every ACCOUNT, sorted by score (custom insertion sort).
void buildRiskRows(const std::vector<Entity>& entities,
                   const std::vector<int>& excessCount,
                   const std::vector<Alert>& alerts,
                   std::vector<RiskRow>& rows);
// Accounts with score >= WATCHLIST_THRESHOLD, sorted by id (insertion sort).
void buildWatchlist(const std::vector<RiskRow>& rows, std::vector<RiskRow>& watchlist);
// Custom binary search on the id-sorted watchlist. Returns index or NOT_FOUND.
int binarySearchWatchlist(const std::vector<RiskRow>& watchlist, const std::string& id,
                          std::vector<SearchStep>& steps);
void rankRiskAndWatchlist(const std::vector<Entity>& entities,
                          const std::vector<int>& excessCount,
                          const std::vector<Alert>& alerts);
void exportReport(const std::vector<Entity>& entities,
                  const std::vector<Need>& needs,
                  const std::vector<int>& excessCount,
                  const std::vector<Alert>& sortedAlerts);
// Prints an alert table to any stream (std::cout or a file).
void printAlerts(const std::vector<Alert>& alerts, std::ostream& out);

// ---------------------------------------------------------------
// Umaima - attack_sim.cpp (live attack simulation)
// ---------------------------------------------------------------
// One simulated attacker action plus the kill-chain stage it belongs to.
struct AttackStep {
    Event ev;
    std::string stage;     // e.g. "INITIAL ACCESS"
    std::string note;      // what the attacker is doing, in plain words
};
// Builds a staged attack for one ACCOUNT, starting at startMinutes, that
// follows the account's BFS attack path. pathOut gets the path (may be
// empty when no protected target is reachable). Returns false if the
// account is not an ACCOUNT or the start time is invalid.
bool buildAttackScenario(const std::vector<Entity>& entities, int attackerIdx, int startMinutes,
                         std::vector<AttackStep>& steps, std::vector<int>& pathOut);
// Copies the real events and inserts the attack events in time order
// (custom insertion sort), so the detection rules can run on both.
void mergeAttackEvents(const std::vector<Event>& events, const std::vector<AttackStep>& steps,
                       std::vector<Event>& merged);
// Menu option 9: asks for an account and a start time, plays the attack,
// re-runs detection and risk scoring, and prints what changed. The data
// files are never modified.
void simulateAttack(const std::vector<Entity>& entities, const std::vector<Need>& needs,
                    const std::vector<Event>& events, const std::vector<Rule>& rules);

// ---------------------------------------------------------------
// Umaima - cli_menu.cpp (the text menu, shared by ./bluorb and the
// website's CLI mode)
// ---------------------------------------------------------------
void runMenu(std::vector<Entity>& entities, std::vector<Permission>& perms,
             std::vector<Need>& needs, std::vector<Event>& events, std::vector<Rule>& rules);

#endif
