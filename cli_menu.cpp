#include "itdr.h"
#include <iostream>
#include <string>

// =====================================================================
// cli_menu.cpp: the interactive text menu (Umaima)
//
// The same menu runs in two places:
//   - the terminal:  ./bluorb   (main.cpp loads the data, then calls runMenu)
//   - the website:   CLI mode   (the WebAssembly bridge calls runMenu)
//
// It connects every member's functions:
//   Moiz  : loadData (called before the menu)
//   Zark  : findEntityIndex, printEntityPermissions, findAttackPath
//   Arooj : generateExcessAccessReport, whatIfSimulation
//   Amna  : detectSuspiciousActivity, sortAlerts, printHeatmap
//   Umaima: rankRiskAndWatchlist, exportReport, printAlerts, simulateAttack
// =====================================================================

static void printMenu() {
    std::cout << "==============================================" << std::endl;
    std::cout << " BLUORB ITDR & EDR" << std::endl;
    std::cout << "==============================================" << std::endl;
    std::cout << " 1. Show direct permissions of an entity" << std::endl;
    std::cout << " 2. Find attack path (BFS)" << std::endl;
    std::cout << " 3. Excess access report" << std::endl;
    std::cout << " 4. What-if simulation (remove a permission)" << std::endl;
    std::cout << " 5. Detect suspicious activity (sorted alerts)" << std::endl;
    std::cout << " 6. Activity heatmap (4-hour blocks)" << std::endl;
    std::cout << " 7. Risk ranking and watchlist" << std::endl;
    std::cout << " 8. Export findings report" << std::endl;
    std::cout << " 9. Simulate a live attack" << std::endl;
    std::cout << " 0. Exit" << std::endl;
    std::cout << "==============================================" << std::endl;
}

// Reads one menu choice (0 to 9). Letters, blanks, long numbers and
// end-of-input can never cause an infinite loop.
static int readMenuChoice() {
    while (true) {
        std::cout << "Enter your choice (0-9): ";
        std::cin >> std::ws;                       // skip leftover newlines
        std::string line;
        if (!std::getline(std::cin, line)) {
            if (std::cin.eof()) {                  // input closed: leave the program
                std::cout << std::endl;
                return 0;
            }
            std::cin.clear();                      // recover from a failed read
            std::cin.ignore(10000, '\n');
            std::cout << "Invalid input. Please enter a number from 0 to 9." << std::endl;
            continue;
        }
        while (!line.empty() && (line[line.size() - 1] == ' ' || line[line.size() - 1] == '\t' ||
                                 line[line.size() - 1] == '\r')) {
            line.erase(line.size() - 1);
        }
        if (line.size() == 1 && line[0] >= '0' && line[0] <= '9') {
            return line[0] - '0';
        }
        std::cout << "Invalid choice. Please enter a number from 0 to 9." << std::endl;
    }
}

// Reads one word (an id or a name). Returns false if input failed.
static bool readToken(const std::string& prompt, std::string& token) {
    std::cout << prompt;
    if (!(std::cin >> token)) {
        if (!std::cin.eof()) {
            std::cin.clear();
            std::cin.ignore(10000, '\n');
        }
        std::cout << "Invalid input." << std::endl;
        return false;
    }
    return true;
}

static bool isAll(const std::string& s) {
    return s == "all" || s == "ALL" || s == "All";
}

// Runs the detection engine and sorts the alerts.
static void runDetection(const std::vector<Entity>& entities, const std::vector<Event>& events,
                         const std::vector<Rule>& rules, std::vector<Alert>& alerts) {
    alerts.clear();
    detectSuspiciousActivity(entities, events, rules, alerts);
    sortAlerts(alerts);
}

void runMenu(std::vector<Entity>& entities, std::vector<Permission>& perms,
             std::vector<Need>& needs, std::vector<Event>& events, std::vector<Rule>& rules) {
    (void)perms;   // already stored in permMatrix by loadData
    std::vector<int> excessCount;
    std::vector<Alert> alerts;

    bool running = true;
    while (running) {
        printMenu();
        int choice = readMenuChoice();
        std::cout << std::endl;

        if (choice == 1) {
            std::string t;
            if (readToken("Enter entity id or name: ", t)) {
                printEntityPermissions(entities, t);
            }
        } else if (choice == 2) {
            std::string t;
            if (readToken("Enter account id or name (or all): ", t)) {
                std::vector<int> path;
                if (isAll(t)) {
                    for (size_t i = 0; i < entities.size(); i++) {
                        if (entities[i].type == ACCOUNT) {
                            findAttackPath(entities, (int)i, path, true);
                        }
                    }
                } else {
                    int idx = findEntityIndex(entities, t);
                    if (idx == NOT_FOUND) {
                        std::cout << "Entity '" << t << "' not found." << std::endl;
                    } else {
                        findAttackPath(entities, idx, path, true);
                    }
                }
            }
        } else if (choice == 3) {
            generateExcessAccessReport(entities, needs, excessCount, true);
        } else if (choice == 4) {
            whatIfSimulation(entities, needs);
        } else if (choice == 5) {
            runDetection(entities, events, rules, alerts);
            std::cout << "=== ALERTS (" << alerts.size() << ") ===" << std::endl;
            printAlerts(alerts, std::cout);
        } else if (choice == 6) {
            printHeatmap(events);
        } else if (choice == 7) {
            generateExcessAccessReport(entities, needs, excessCount, false);
            runDetection(entities, events, rules, alerts);
            rankRiskAndWatchlist(entities, excessCount, alerts);
        } else if (choice == 8) {
            generateExcessAccessReport(entities, needs, excessCount, false);
            runDetection(entities, events, rules, alerts);
            exportReport(entities, needs, excessCount, alerts);
        } else if (choice == 9) {
            simulateAttack(entities, needs, events, rules);
        } else {
            std::cout << "Goodbye." << std::endl;
            running = false;
        }
        std::cout << std::endl;
    }
}
