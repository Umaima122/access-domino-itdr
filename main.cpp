#include "itdr.h"
#include <iostream>

// =====================================================================
// main.cpp: entry point of the BluOrb terminal program (Umaima)
//
// Loads the five data files with Moiz's loadData, then starts the menu
// in cli_menu.cpp. The website's CLI mode runs the same runMenu().
//
// Build and run:
//   g++ -std=c++11 -Wall -Wextra -o bluorb *.cpp
//   ./bluorb
// =====================================================================

int main() {
    std::vector<Entity> entities;
    std::vector<Permission> perms;
    std::vector<Need> needs;
    std::vector<Event> events;
    std::vector<Rule> rules;

    std::cout << "Loading data from data/ ..." << std::endl;
    if (!loadData(entities, perms, needs, events, rules)) {
        std::cout << "Could not load the data files. Run the program from the project folder "
                  << "that contains data/." << std::endl;
        return 1;
    }
    std::cout << std::endl;

    runMenu(entities, perms, needs, events, rules);
    return 0;
}
