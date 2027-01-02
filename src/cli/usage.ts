export const USAGE = `usage: phaseproof <command>

  init [--check "<cmd>"]... [--phase NN]
                              start tracking this project (checks run before every gate)
  status                      current phase and what it is waiting on
  approve <phase> [--quick] [--new-base]
                              owner sign-off that opens code for a phase (also clears a block)
  check [phase]               run the configured checks and record the result
  gate <phase>                re-run checks, read the code review, close the phase
  block [phase]               stop the phase after a failed code review until the owner decides
  next                        move to the next phase once the gate has passed
  roles [set <role> <model> [--effort <level>] | preset <default|lean|max>]
                              which model and effort each agent runs on, or change them
  facts [path]... | --since [base]
                              facts in docs/learnings.md and ADRs bound to these files,
                              or to the code changed since the approval's base
  affected [base] [--all]     the files that use what you changed and that you did not change,
                              found by name; works in any git repository, without init
  unnoticed [base] [--test "<cmd>"] [--then "<cmd>"] [--setup "<cmd>"] [--minutes <n>]
                              which parts of your change the tests still pass without, each undone
                              in a temporary copy; works in any git repository, without init
                              (with --setup, node_modules is not brought over: it has to install too)
  allow <provider> | allow --remove <provider>
                              owner only: let a reviewer from another AI see the phase
  providers                   the outside reviewers phaseproof knows, and which are allowed
  review docs|code [--only <provider>] [--outside-only]
                              ask each allowed reviewer and save its reply; the first review too
                              where the script fetches it (--outside-only skips that one)
  install <host> | uninstall <host>
                              owner only: put the write gate into codex, copilot, gemini or antigravity, or take it out
  hosts                       every tool phaseproof knows, and how far each is supported
  stack                       map what this project talks to (databases, queues, outside APIs)
                              from its files, and write .phaseproof/stack.json
  sim init [--mock <api>=<spec>@<service>.<KEY>]... | up | down | status [--calls <api>]
                              write a first sim/ from the stack map, run the whole system in Docker
                              with the network cut off and outside APIs mocked, stop it, inspect it
  sim run [--ref base|head] [--before-image <service>=<image>]... [scenario...]
                              build the images, run the scenarios in the sealed simulation, write the record
  sim compare [--before-image <service>=<image>]... [scenario...]
                              run the scenarios against the before image (twice) and the after image
  sim pull-browser [--check]  the browser image the simulation's browser steps run in: name and size, and
                              (without --check) the download, which is large; the owner says yes first
  proof [--no-run] [--zip] [--single-file] [--out <folder>] [--before-image <service>=<image>]...
                              run the compare and write the report a tester opens, with its screenshots
                              and videos, in .phaseproof/proof/, and the record the gate reads
  sim drift                   what the mocks answered in the last sealed run against what the real
                              APIs answered in the last online run, call by call
  sim run --online [scenario...] | sim up --online
                              owner only, in a terminal: the same with the network on and real requests
  doctor                      check the setup and say what to fix
  report                      what the reviews and gates caught, phase by phase`;
