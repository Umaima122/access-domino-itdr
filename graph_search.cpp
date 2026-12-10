#include "itdr.h"
#include <iostream>
#include <queue>

// =====================================================================
// Part B: Search & Graph Traversal (Zark)
//
// Functions in this file:
//   findEntityIndex         - linear search by id or name
//   printEntityPermissions  - list everything an entity directly connects to
//   findAttackPath          - BFS from an account to the nearest protected target
//
// When Umaima merges, this goes into itdr_graph.cpp after Part A (Moiz).
// Arooj (excess access) and Amna (PATH_PROBING) both call these functions.
// =====================================================================

// ---------------------------------------------------------------------
// Helpers (static, so they do not clash with other members' helpers)
// ---------------------------------------------------------------------

// Lower-case copy of a string, used for case-insensitive matching.
static std::string zarkLower(const std::string& s) {
    std::string r = s;
    for (size_t i = 0; i < r.size(); i++) {
        if (r[i] >= 'A' && r[i] <= 'Z') {
            r[i] = (char)(r[i] - 'A' + 'a');
        }
    }
    return r;
}

static const char* zarkTypeName(EntityType t) {
    switch (t) {
        case ACCOUNT:  return "ACCOUNT";
        case GROUP:    return "GROUP";
        case RESOURCE: return "RESOURCE";
        case ENDPOINT: return "ENDPOINT";
        default:       return "UNKNOWN";
    }
}

// A "protected target" is a protected RESOURCE or ENDPOINT.
static bool zarkIsProtectedTarget(const Entity& e) {
    return e.isProtected && (e.type == RESOURCE || e.type == ENDPOINT);
}

// ---------------------------------------------------------------------
// 1. Custom linear search
// ---------------------------------------------------------------------
// Checks every entity's id AND name (case-insensitive, so "alice",
// "Alice" and "A01" all work). Returns the index, or NOT_FOUND (-1).
int findEntityIndex(const std::vector<Entity>& entities, const std::string& idOrName) {
    std::string key = zarkLower(idOrName);
    for (size_t i = 0; i < entities.size(); i++) {
        if (zarkLower(entities[i].id) == key || zarkLower(entities[i].name) == key) {
            return (int)i;
        }
    }
    return NOT_FOUND;
}

// ---------------------------------------------------------------------
// 2. Print direct (outgoing) permissions of one entity
// ---------------------------------------------------------------------
void printEntityPermissions(const std::vector<Entity>& entities, const std::string& idOrName) {
    int idx = findEntityIndex(entities, idOrName);
    if (idx == NOT_FOUND) {
        std::cout << "Entity '" << idOrName << "' not found." << std::endl;
        return;
    }

    std::cout << "Direct permissions of " << entities[idx].id << " ("
              << entities[idx].name << ", " << zarkTypeName(entities[idx].type) << "):" << std::endl;

    int count = 0;
    // Scan row idx of the matrix. Only the first entities.size() columns are real.
    for (size_t v = 0; v < entities.size(); v++) {
        if (permMatrix[idx][v] == 1) {
            std::cout << "  -> " << entities[v].id << " (" << entities[v].name << ", "
                      << zarkTypeName(entities[v].type) << ")";
            if (zarkIsProtectedTarget(entities[v])) {
                std::cout << "  [PROTECTED TARGET]";
            }
            std::cout << std::endl;
            count++;
        }
    }
    if (count == 0) {
        std::cout << "  (no outgoing permissions)" << std::endl;
    }
}

// ---------------------------------------------------------------------
// 3. BFS attack path
// ---------------------------------------------------------------------
// Starts at startIdx (must be an ACCOUNT) and walks the graph level by
// level, so the first protected RESOURCE/ENDPOINT it reaches is the
// nearest one (fewest hops).
//
// pathOut : filled with entity indices from the account to the target,
//           e.g. {0, 6, 9, 18} = A01 -> G01 -> G04 -> E02.
//           Cleared (empty) when no path exists.
// printIt : true  = print the hop-by-hop chain (menu option)
//           false = silent (used by Amna's PATH_PROBING rule)
// Returns true if a protected target was reached, false otherwise.
bool findAttackPath(const std::vector<Entity>& entities, int startIdx,
                    std::vector<int>& pathOut, bool printIt) {
    pathOut.clear();

    int n = (int)entities.size();
    if (startIdx < 0 || startIdx >= n) {
        if (printIt) std::cout << "Invalid start entity." << std::endl;
        return false;
    }
    if (entities[startIdx].type != ACCOUNT) {
        if (printIt) std::cout << entities[startIdx].id << " is not an ACCOUNT." << std::endl;
        return false;
    }

    bool visited[MAX_ENTITIES];
    int parent[MAX_ENTITIES];
    for (int i = 0; i < MAX_ENTITIES; i++) {
        visited[i] = false;
        parent[i] = NOT_FOUND;
    }

    std::queue<int> q;
    visited[startIdx] = true;
    q.push(startIdx);

    int target = NOT_FOUND;
    while (!q.empty() && target == NOT_FOUND) {
        int u = q.front();
        q.pop();

        for (int v = 0; v < n; v++) {
            if (permMatrix[u][v] == 1 && !visited[v]) {
                visited[v] = true;
                parent[v] = u;
                if (zarkIsProtectedTarget(entities[v])) {
                    target = v;      // first one found is the nearest
                    break;
                }
                q.push(v);
            }
        }
    }

    if (target == NOT_FOUND) {
        if (printIt) {
            std::cout << "No attack path from " << entities[startIdx].id << " ("
                      << entities[startIdx].name << ") to any protected target." << std::endl;
        }
        return false;
    }

    // Rebuild the path by following parent[] from the target back to the
    // start, then reverse it so it reads start -> target.
    std::vector<int> reversed;
    for (int cur = target; cur != NOT_FOUND; cur = parent[cur]) {
        reversed.push_back(cur);
    }
    for (int i = (int)reversed.size() - 1; i >= 0; i--) {
        pathOut.push_back(reversed[i]);
    }

    if (printIt) {
        std::cout << "Attack path from " << entities[startIdx].id << " ("
                  << entities[startIdx].name << "), "
                  << (int)pathOut.size() - 1 << " hop(s):" << std::endl;
        std::cout << "  ";
        for (size_t i = 0; i < pathOut.size(); i++) {
            const Entity& e = entities[pathOut[i]];
            std::cout << e.id << " (" << e.name << ")";
            if (i + 1 < pathOut.size()) std::cout << " -> ";
        }
        std::cout << "  [PROTECTED TARGET]" << std::endl;
    }
    return true;
}
