# Access Domino ITDR & EDR

**Excess Privilege and Escalation Attempt Detector with EDR Telemetry**
Programming Fundamentals (CS-111), Fall 2026, Air University, Islamabad

Access Domino is a C++ program that models an organization's accounts, groups, resources and endpoints as a permission graph. It finds how an attacker could hop from an ordinary account to a protected target, flags access that nobody asked for, scans event logs for suspicious behaviour (including endpoint process events), scores each account's risk, and exports a findings report.

The same C++ code also powers the **website** in `frontend/`. During the build it is compiled to **WebAssembly**, so the browser runs the team's real functions (no JavaScript copy of the algorithms).

**Live demo:** _add your Netlify link here, for example https://access-domino-itdr.netlify.app_

## Features

- Loads five simulation files with validation (bad lines are skipped and reported by line number)
- Stores the permission graph in a 50 x 50 adjacency matrix
- Breadth-First Search attack paths from any account to the nearest protected target
- Excess access report: protected targets an account can reach but does not need
- What-if simulation: remove one permission, see which attack routes break, then restore it
- Rule engine with six detection rules, including an EDR rule for process execution on endpoints
- Alerts sorted by severity with a custom insertion sort
- 2-D activity heatmap in 4-hour blocks
- Combined risk score, watchlist file and binary search check
- Findings report with remediation recommendations
- Web interface with 10 pages: Command Center, Access Graph, Attack Paths, Excess Access, What-If, Threat Detection, Endpoint Detection, Risk Intelligence, Watchlist and Reports

## Project structure

```text
access-domino-itdr/
├── README.md
├── .gitignore
├── netlify.toml        Website build settings for Netlify
├── itdr.h              Shared header: constants, enums, structs, function signatures
├── main.cpp            9-option CLI menu with input validation
├── loader.cpp          Parsing and data loading
├── graph_search.cpp    Linear search, entity permissions, BFS attack path
├── excess_access.cpp   Excess access report and what-if simulation
├── detect.cpp          Rule engine, EDR detection, alert sorting, heatmap
├── risk_report.cpp     Risk scoring, watchlist, binary search, report export
├── data/
│   ├── entities.txt
│   ├── permissions.txt
│   ├── needs.txt
│   ├── events.txt
│   └── rules.txt
└── frontend/           React + TypeScript website
    ├── engine/wasm_bridge.cpp     Connects the C++ functions to the website
    ├── scripts/build-engine.mjs   Compiles the C++ files to engine.wasm
    └── src/                       Pages, components and styles
```

## Build and run the C++ program

Requires g++ with C++11 support. Run from the project folder so that `data/` is found.

```bash
g++ -std=c++11 -Wall -Wextra -o itdr *.cpp
./itdr
```

On Windows (MinGW) the same command works and produces `itdr.exe`.

## Run the website on your own computer (optional)

Requires Node.js 20 or newer.

```bash
cd frontend
npm install
npm run dev
```

`npm run dev` and `npm run build` first run `scripts/build-engine.mjs`, which compiles `loader.cpp`, `graph_search.cpp`, `excess_access.cpp`, `detect.cpp`, `risk_report.cpp` and `frontend/engine/wasm_bridge.cpp` into `public/engine/engine.wasm` with Clang (a WebAssembly build of Clang installed from npm, so no C++ compiler needs to be installed). It also copies `data/*.txt` next to it.

## How the website talks to C++

1. The browser downloads `engine.wasm` and the five data files.
2. The C++ `loadData()` reads the files with `std::ifstream` from a small in-memory file system.
3. The website calls one exported function, `ad_call("command")`, for example `path A01` or `whatif G01 G04`.
4. `wasm_bridge.cpp` runs the team's functions (`findAttackPath`, `whatIfSimulation`, `detectSuspiciousActivity`, `binarySearchWatchlist`, `exportReport` and others) and returns the results as JSON. Anything those functions print is returned too and shown in the "C++ OUTPUT" panels.

## Deploying (Netlify)

Netlify reads `netlify.toml`: it builds from `frontend/`, runs `npm run build` and publishes `frontend/dist`. Every merge into `main` redeploys the site automatically.

## Menu (C++ program)

| Option | Action |
|---|---|
| 1 | Show direct permissions of an entity |
| 2 | Find attack path (BFS), for one account or all |
| 3 | Excess access report |
| 4 | What-if simulation |
| 5 | Detect suspicious activity (sorted alerts) |
| 6 | Activity heatmap |
| 7 | Risk ranking and watchlist (writes `watchlist.txt`) |
| 8 | Export findings report (writes `findings_report.txt`) |
| 9 | Exit |

## Data file formats

All files are comma separated, one record per line. Lines starting with `#` are comments.

| File | Format |
|---|---|
| entities.txt | `id,name,type,protected` (type: ACCOUNT, GROUP, RESOURCE, ENDPOINT; protected: 0 or 1) |
| permissions.txt | `fromId,toId,permType` (READ, EDIT, MEMBER_OF, CONTROLS, CONTAINS) |
| needs.txt | `accountId,targetId` (what the account legitimately needs) |
| events.txt | `HH:MM,accountId,action,targetId,result` (LOGIN, READ, EDIT, ADD_MEMBER, GRANT, PROCESS_EXEC; ALLOWED or DENIED) |
| rules.txt | `ruleName,param1,param2` |

Detection rules:

| Rule | Severity | param1 | param2 |
|---|---|---|---|
| REPEATED_DENIALS | HIGH | number of denials | window in minutes |
| OFF_HOURS | LOW | start hour | end hour (allowed hours) |
| PERM_TAMPERING | CRITICAL | number of attempts | window in minutes |
| PATH_PROBING | HIGH | unused | unused |
| BURST | MEDIUM | number of events | window in minutes |
| UNAUTHORIZED_PROCESS | HIGH | unused | unused |

## Algorithms used

- Custom linear search (`findEntityIndex`)
- Breadth-First Search with queue, visited and parent arrays (attack paths and reachability)
- Custom insertion sort (events by time, alerts by severity, accounts by risk, watchlist by id)
- Custom binary search on the sorted watchlist
- 2-D array for the activity heatmap
- Sliding time window for the detection rules

## Sample output

Attack path (menu option 2):

```text
Attack path from A01 (alice), 3 hop(s):
  A01 (alice) -> G01 (Helpdesk) -> G04 (ITAdmins) -> E02 (AdminWorkstation)  [PROTECTED TARGET]
```

Excess access (menu option 3):

```text
A01 (alice)
   [EXCESS ACCESS] R03 DomainController (reachable but not in needs)
   [EXCESS ACCESS] R04 BackupVault (reachable but not in needs)
   [EXCESS ACCESS] E02 AdminWorkstation (reachable but not in needs)
   [EXCESS ACCESS] E03 FileServerHost (reachable but not in needs)
   Excess count: 4
```

Alerts (menu option 5, first rows):

```text
#   Severity  Time   Account  Rule                  Details
1   CRITICAL  02:21  A04      PERM_TAMPERING        2 ADD_MEMBER/GRANT attempts between 02:20 and 02:21 (limit 2 in 30 min)
2   HIGH      02:13  A04      REPEATED_DENIALS      3 denied attempts between 02:10 and 02:13 (limit 3 in 10 min)
3   HIGH      02:20  A04      PATH_PROBING          touched G02 (Finance), hop 2 of its attack path to R01
```

Risk ranking (menu option 7):

```text
Rank  Account  Name        Excess  AlertPts    Score  Watchlist
1     A04      dave        1       26          31     YES
2     A01      alice       4       5           25     YES
3     A05      eve         1       11          16     YES
```

## Team

| Member | Roll no. | Contribution |
|---|---|---|
| Umaima Tabarak Qureshi (Team Lead) | 2603582 | `main.cpp`, `risk_report.cpp`, `itdr.h`, website (`frontend/`), README, integration |
| Muhammad Moiz Nasir | 2603585 | `loader.cpp`, `data/` |
| Zark Saeed Khan Lodhi | 2603633 | `graph_search.cpp` |
| Arooj Kashif | 2603657 | `excess_access.cpp` |
| Amna Binte Fazal | 2603552 | `detect.cpp` |

This project uses simulated data. It does not monitor real accounts or devices.
