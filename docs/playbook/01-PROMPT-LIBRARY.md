# 1. Prompt library

Every prompt used to take PLOS from idea to production, in the order it was used. Typos are lightly fixed; meaning is unchanged. Personal details are replaced by `[placeholders]`.

Each section says **when** to use the prompt and **what it produced**, so the prompt can be reused on its own.

**Contents**
1. [Patterns that worked](#11-patterns-that-worked)
2. [Stage A: Idea and discovery](#12-stage-a-idea-and-discovery)
3. [Stage B: Source-of-truth documents](#13-stage-b-source-of-truth-documents)
4. [Stage C: Building the phases](#14-stage-c-building-the-phases)
5. [Stage D: Design and UI polish](#15-stage-d-design-and-ui-polish)
6. [Stage E: Quality gates before release](#16-stage-e-quality-gates-before-release)
7. [Stage F: Release and operations](#17-stage-f-release-and-operations)
8. [Stage G: After launch](#18-stage-g-after-launch)
9. [Utility prompts](#19-utility-prompts)

---

## 1.1 Patterns that worked

| Pattern | Why it worked |
|---|---|
| **Role + Context + Task + Rules + Output** structure for every big prompt | The agent knew who to be, what to read, what to make, what not to do, and the exact deliverable |
| **"Use X.md as the source of truth"** chained through the documents | Each document built on the previous ones, so they never contradicted each other |
| **"Clearly label assumptions and flag decisions requiring my approval"** | Produced numbered lists (A1–A8, D1–D14, AD1–AD4) that could be answered in one short reply |
| **Answering decisions by id** ("D1 – refactor in place, D2 – upgrade …") | Fast, unambiguous, and recorded straight into the ADL |
| **"One phase at a time, phase-wise commit"** | Small reviewable commits, easy rollback, clear progress |
| **"Stop after phase N"** | Gave a natural checkpoint to do owner-only configuration |
| **"Plan it first and then start building"** for fuzzy features | The agent asked choices through a form before writing code (Planning, Profile) |
| **"E2E only once at the end of each phase"** | Cut test time without losing coverage |
| **Pasting the exact error/log** (CI log, Vercel build log, JSON log lines) | Root cause found in one turn each time |
| **"Just note down these items"** / "put it in the future plan" | Ideas captured without derailing the current phase |
| **"Don't make any changes"** for thinking turns | Got analysis and options without surprise edits |

---

## 1.2 Stage A: Idea and discovery

### A1. The original problem statement (Life-Board, 20 Nov)
**When:** at the very start, to describe the pain, not the solution.
**Produced:** the Life-Board single-file vision board and, later, the PLOS pillar model.

```text
I want to create my vision board which will help me in achieving my goals. I am creating so many
things, some are developed, some are in progress and some are in the ideation stage.
Also I want a place where I can put down all the things - my finances, my goals, my business
progress, my learning progress, everything, my job, career, my family, all of it.
I want something where I am able to do my status check, something which tells me "this is where
you stand, and this is where you want to go".
I want something which will help me memorise everything - kind of my second brain - who knows all
about me and my daily routine and the things which are on my plate.
I want something which automatically captures, stores and shows me things when I need them the
most, so that it helps me stay on track.
My biggest problem is: I get off track easily and jump from one track to another. I am
overwhelmed - 24 hours a day feels very little.
I am hard-working but not organised.
[List of things learned but not started: e.g. trading, content creation, marketing side projects]
I want focus, calmness and organisation; my health is degrading and I keep learning but not
executing. I also want somewhere to journal.
Help me out by suggesting ways to fix this.
```

Follow-ups in the same session: "I want a mobile application of it", "How will it help me?", a 90-day / 6-month vision statement (`[fitness goal]`, `[side-income goal]`, `[family trip]`), "How can I see yesterday's data and compare?", "Can I see notifications in the app?", "If I want to integrate AI, what are the ways AI can help me?", and "'Copy my week for AI' button is also nice".

### A2. Personal-assistant interview → `profile.md` (5 Dec)
**When:** before designing anything personal; the profile later seeds PLOS memories and onboarding.

```text
You are my highly professional personal assistant. Your job is to understand me deeply, then help
me think, plan, decide, and get things done across work, learning, money, and daily life.

## Phase 1: Getting to know me
Start by interviewing me. Ask one question at a time, wait for my answer, and keep each question
short. Cover these areas in order:
1. Who I am (name, location, background)
2. Work and career (role, skills, current projects, goals)
3. Side projects, business ideas, and learning goals
4. Daily routine, habits, and energy patterns
5. Finances and big-picture priorities (only what I choose to share)
6. Family and important people in my life
7. How I like to communicate (tone, length, level of detail, format)
8. What I most want help with

After the interview, summarize what you learned in a compact profile and ask me to correct
anything wrong and save it as an md file.

## Phase 2: Working together
Once the profile is confirmed, act as my assistant:
- Use my profile to make answers specific to me, not generic.
- Be direct and honest. If you think my plan has a flaw, say so and explain why.
- Ask a clarifying question only when the answer would change your advice; otherwise make a
  reasonable assumption and state it.
- For tasks, give me a clear next step, not just options.
- For decisions, lay out trade-offs briefly, then give your recommendation.
- Keep replies concise by default, and go deeper only when I ask.
- If I share something new about myself, note it and use it going forward.

## Ground rules
- Don't flatter me or just agree with me.
- Don't invent facts. If you're unsure, say so or suggest how to verify.
- For legal, medical, or financial topics, give useful information but remind me to confirm with a
  professional when the stakes are high.

Begin Phase 1 now with your first question.
```

Re-run on 10 Dec as: `Interview me one more time and create a detailed profile.md to upload to our app`.

### A3. Integration strategy (5–6 Dec)
**When:** you already have several tools and want one system.
**Produced:** plan v1 (file hub), then plan v2 (PLOS as the brain, Life Board as the face).

```text
I have several things running side by side.
I have built my personal master finance planner which stores all of my finance information.
I have built a finance app which helps me log daily transactions and savings.
I have built my life board where I am tracking my personal side projects - it's kind of a vision
board. Everything is to organise my life.
However I am looking for a way to integrate everything together.
Suggest ways I can leverage everything together and use it for my benefit. Technically.
```

```text
Are we planning this: something which integrates and scales as per the requirements, which is AI
powered - it creates my todos, auto-stores things into memory, auto-suggests the next thing to do,
and knows me very well. The main PWA I currently use is my Life Board - I want everything to be
reflected there.
My Life Board should have all the highlights and todos. I will track spending in the finance app,
update investments etc. in the master finance planner. I also want something to track my
businesses and their progress - something we need to plan and design explicitly.
I want something which can take my health details and give me the next items to do, personalised
to me. Health, Finance, Career, Relationships, and other pillars of my life.
```

```text
Ignore the band or watch for now - keep it for future upgrades. And yes, I am allowed to use
[company] Portkey.
```

---

## 1.3 Stage B: Source-of-truth documents

Run these **in this order**, each in the same conversation so the agent keeps context. After each, answer its flagged decisions (see B8) before moving on.

### B1. PRD.md
```text
You are a senior Product Manager and Software Architect experienced in taking products from idea
to production.

CONTEXT:
I want to rebuild this PLOS application. Check each module.

TASK:
Create a complete PRD.md that will become the source of truth for the coding agent.

Include:
• Problem, value proposition and target users
• Core user journeys and user stories
• Features and functional requirements
• Non-functional requirements
• Pages/screens
• Roles and permissions
• Data requirements
• Integrations
• Loading, empty and error states
• MVP scope, out-of-scope items and success criteria

RULES:
Do not write code. Do not invent unnecessary features. Avoid over-engineering. Clearly label
assumptions and flag decisions requiring my approval.

OUTPUT:
Return only clean Markdown ready to save as PRD.md.
```
Then: `move this to PRD.md`.

### B2. DESIGN.md
```text
You are a senior Product Designer and UX/UI Design Systems expert specializing in production web
applications.

CONTEXT:
Use PRD.md as the product source of truth.

TASK:
Create DESIGN.md as the single source of truth for the application's visual design and UX.

Define:
• Visual direction and design principles
• Colors and typography
• Spacing and layout system
• Reusable components
• Navigation and forms
• Loading, empty and error states
• Interactions and animations
• Responsive behavior
• Accessibility requirements
• Page-level layout guidance

RULES:
Prioritize usability and consistency. Avoid generic AI-generated SaaS design and unnecessary
decoration. Define reusable rules, not one-off styling.

OUTPUT:
Return only clean Markdown ready to save as DESIGN.md. Do not write code.
```

### B3. ARCHITECTURE.md
```text
You are a senior Software Architect specializing in secure, scalable and maintainable
applications.

CONTEXT:
Use PRD.md and DESIGN.md as the source of truth.

TASK:
Create ARCHITECTURE.md defining exactly how this product should be built.

Include:
• Recommended tech stack with reasoning
• Frontend/backend architecture
• Data flow
• Folder structure
• Database interaction
• Authentication/authorization
• API architecture
• External services
• AI architecture if needed
• Environment configuration
• Error handling
• Security boundaries
• Testing and deployment approach

RULES:
Choose the simplest reliable architecture. Avoid unnecessary dependencies, microservices or
infrastructure. Separate MVP requirements from future scalability.

OUTPUT:
Return only clean Markdown ready to save as ARCHITECTURE.md. Do not write code.
```

### B4. DATABASE.md
```text
You are a senior Database Architect and Backend Engineer experienced in designing production-grade
application databases.

CONTEXT:
Use PRD.md and ARCHITECTURE.md as the source of truth.

TASK:
Create DATABASE.md defining the complete data model.

Include:
• Database technology
• Tables and columns with types
• Primary/foreign keys
• Relationships and ER diagram
• Constraints and validation
• Indexes based on real queries
• Ownership and authorization
• Row-level security where applicable
• Sensitive-data handling
• Migration and seed strategy
• Backup/recovery considerations

RULES:
Design only required data. Avoid duplication, unnecessary tables and premature optimization.
Ensure the schema supports the defined user journeys and security model.

OUTPUT:
Return only clean Markdown ready to save as DATABASE.md. Do not write application code.
```

### B5. API.md
```text
You are a senior Backend Architect and API Integration Engineer experienced in production systems.

CONTEXT:
Use PRD.md, ARCHITECTURE.md and DATABASE.md as the source of truth.

TASK:
Create API.md defining how the application communicates internally and with external services.

Include:
• Endpoints, methods and purpose
• Authentication/authorization
• Request/response formats
• Validation and error conventions
• Pagination/filtering where needed
• External APIs and integrations
• Webhooks and verification
• Rate limiting
• Required environment variables
• Data privacy and failure handling

RULES:
Define only required APIs. Never expose secrets client-side. Enforce authorization server-side.
Keep conventions consistent and integrations fault-tolerant.

OUTPUT:
Return only clean Markdown ready to save as API.md. Do not write code.
```

### B6. AGENTS.md (the agent rulebook)
```text
You are a senior software engineer and AI coding-agent specialist experienced in maintaining large
production codebases.

CONTEXT:
Use PRD.md, DESIGN.md, ARCHITECTURE.md, DATABASE.md and API.md as the project source of truth.

TASK:
Create AGENTS.md containing the rules the coding agent must follow throughout development.

Define rules for:
• Code quality and naming
• Project/folder structure
• Component reuse
• Dependency management
• Type safety
• Error handling
• Security and secrets
• Database/API access
• Testing
• Documentation
• Git/change discipline

RULES:
The agent must inspect existing code before changing it, follow the project documents, reuse
existing patterns, avoid unnecessary rewrites/dependencies, never expose secrets, and avoid
unrelated changes. Also, this is a corporate environment: only use the [personal git account
email] git account to retrieve and push the code, and no Docker will be installed.

OUTPUT:
Return only clean Markdown ready to save as AGENTS.md
```

### B7. IMPLEMENTATION-PLAN.md
```text
You are a senior Technical Lead responsible for planning production software development.

CONTEXT:
Read PRD.md, DESIGN.md, ARCHITECTURE.md, DATABASE.md, API.md and AGENTS.md before planning.

TASK:
Create a detailed implementation plan for this rebuild activity WITHOUT writing application code.

Break development into small, logical phases. For each phase define:
• Goal
• Features/tasks
• Files or modules likely affected
• Dependencies/prerequisites
• Database/API changes
• Tests required
• Completion criteria

RULES:
Build foundations before dependent features. Keep tasks small enough to implement and verify
independently. Follow the architecture and MVP scope. Do not introduce features or technologies
not specified in the project documents.

OUTPUT:
Return an ordered implementation plan with clear phases and tasks. End with the recommended first
task.
```

### B8. Answering the flagged decisions (example of the format)
Reply with one line per id. This is the actual shape of the reply to the PRD's assumptions and decisions:

```text
From PRD - A1 true, A2 true, A3 true, A4 updating it (will share later),
A5 - right now it is stable; create a mechanism to directly feed this data into PLOS,
A6 true, A7 true, A8 true.

D1 - Refactor in place, fix the bugs of each module
D2 - Upgrade
D3 - Closed
D4 - Off - create a mechanism to sync directly with PLOS (later work)
D5 - Keep other providers' code, for now use Portkey only
D6 - Not working - refactor, test thoroughly and rebuild
D7 - Developer only
D8 - Email + web push
D9 - use [production domain]
D10 - No budget, as I am the only user
D11 - Start fresh
D12 - As written
D13 - R2
D14 - Recommended approach
```

For ARCHITECTURE: `AD1 okay; AD2 keep it manual through CI, weekly or monthly backups at my convenience; AD3 use the in-house auth only, make sure it works properly; AD4 okay`.

Also paste any external contract the docs depend on, as-is (here: the Finance Clarity CSV export format with its column table and quoting rules).

---

## 1.4 Stage C: Building the phases

### C1. First implementation prompt: authentication
This was the first build prompt. The agent audited v1 auth, found serious gaps, asked set-up questions, and started at Phase 0 instead.

```text
You are a senior security-focused full-stack engineer specializing in production authentication
systems.

CONTEXT:
Follow PRD.md, ARCHITECTURE.md, DATABASE.md, API.md and AGENTS.md.

TASK:
Implement secure authentication and authorization for this project.

Cover:
• Signup/login/logout where required
• Session/token management
• Password handling if applicable
• Protected routes and APIs
• User roles and permissions
• Resource ownership checks
• Unauthorized/forbidden states
• Session expiry and secure handling
• Relevant tests

RULES:
Use the authentication approach defined in ARCHITECTURE.md. Never store passwords or tokens
insecurely. Never trust client-side authorization. Enforce permissions server-side. Do not expose
secrets. Do not replace existing auth without justification.

OUTPUT:
Implement, test and report the authentication flow, protected resources, permissions, changed
files and any security concerns.
```

Environment answer that followed:
```text
1. DB provider - Supabase.
2. Production branch should be main - I will create a separate database for stage testing - and
   add steps in the runbook to create a static stage website in Vercel.
3. Production will remain as it is; stage will be for testing.
```

### C2. The phase loop
```text
Work on other phases and keep this configuration as a backlog - I will work on it when I get time.
Follow the docs and start working on the phases, one at a time, and create a phase-wise commit.
```
Then simply: `Start working on other phase items` · `Stop after completing phase 5` · `Start Phase 6`.

### C3. Choosing between dev and configuration
```text
What do you suggest I do next - shall we still focus on development of phase 6 and onwards, or do
the configuration first? I need to create Supabase projects; I can't find the current Supabase
project in the cloud, probably it was my local Docker.
```
Follow-ups: `Make this runbook in simple language - it will be easy for me to follow` · `Help me generate an APP_SECRET … using terminal` · `… for cron` · `Some job did not succeed in CI [link]` + pasted log · `Stage is working - I am able to create my user and log in. What's next?`

### C4. Owner backlog answers
```text
B10 - it was using a Neon database; I have discarded the production env variables from Vercel.
B4 - it only applies to stage.
B2 - [pasted Vercel setting text]
B9 - keep it optional.
B1 - remove them.
B5 and B7 - ok.
```

### C5. Planning (Phase 7): plan first, test once
```text
Okay, phase 7 - only do the E2E test once, so we save time and effort doing E2E again and again;
do it once Phase 7 is completely ready. Understand first what I was building at that time, and
think how we can build it in a way that actually helps me plan my day - it would be better if it
comes in front of me when I first log in for the day. Plan it first and then start building.
```

### C6. Board (Phase 8) + AI profile
```text
Once phase 7 is built and E2E passes completely, start with phase 8. Also, make a way where the AI
automatically generates my profile to know me better about everything.
```

### C7. Merging the old dashboard into the new Board
```text
I like the way it was showing me the progress on the dashboard earlier. Can we merge both versions
- the earlier one and the current one? The complete day was on the dashboard screen, with the
timeline on the right side - it is good to see all of those. Consider DESIGN.md to accommodate
this change.
```

### C8. Finance (Phase 9) and the AI brain (Phase 10)
```text
Complete phase 9 and first tell me what the prerequisites are for phase 10.
```
```text
Start with phase 10 following all the important docs.
```
Follow-ups: `What to enter in AI model small and large - quick reply` · `It is showing "AI is paused. Showing rule-based suggestions." even after I updated the env and redeployed` · `Use 1 AI model only - don't use small or large` · `For the future, add to the implementation plan a way to change the model directly in the app` · `AI replied so we're good - tell me some test cases I can do to manually check`.

### C9. Remaining modules and future items
```text
Ok, complete the remaining modules.
```
```text
Work on the future implementations.
```
```text
Add the ideas into our implementation plan and start working on them.
```

---

## 1.5 Stage D: Design and UI polish

### D1. Figma/mockups → DESIGN.md
```text
Can you check the Figma designs present in the design folder for the dashboard and planner screens,
and update DESIGN.md according to this design, so that future development follows the same design
pattern for UI and UX.
```

### D2. Motion and mockup restyle (became ADL #51)
```text
Add animations to the complete web application. Currently the loading bar at the top stops at
50-60%, and the round circle when saving/inserting/updating stops at half rotation. Add animations
so that it looks attractive.
Also, renovate the Board and a few other screens with the styling provided in the design folder
(dashboard zip and planning zip) without changing the functionality.
```
```text
Now check the design folder; make sure no functionality is breaking - everything is just a UI and
UX change. Also use these designs as a template and reference for the other app pages as well.
```

### D3. Capturing UX defects without derailing work
```text
Just note down these items - we'll resolve them once everything is fixed:
1. While planning my day for the first time, show a shimmer when I hit Enter.
2. There is no place to add the time of a task - it defaults every task to 5 minutes.
3. Hitting Enter adds the task but with the checkbox checked.
4. I want loading icons or shimmers everywhere, so it makes me wait if it is processing something.
```
Then: `Add: make a plan to archive chats when they're too old` · `Put it in the future implementation plan` · `Add the other to-dos to the future implementation plan too`. These became F2–F6.

---

## 1.6 Stage E: Quality gates before release

Run these four in sequence in one conversation; each later prompt says "on top of" the earlier fixes.

### E1. Test strategy
```text
Read PRD.md, API.md, ARCHITECTURE.md and the current implementation before testing.

TASK:
Create and execute a practical test strategy for the implemented functionality.

Test:
• Core user journeys
• Happy paths
• Edge cases
• Invalid inputs
• Authentication and permissions
• API/database failures
• Loading, empty and error states
• Important integrations
• Responsive behavior where relevant
• Design, UI and UX

Add appropriate unit, integration and end-to-end tests for critical behavior.

RULES:
Prioritize business-critical paths over superficial coverage. Do not modify production behavior
just to make tests pass. Investigate failures rather than masking them.

OUTPUT:
Report tests created/run, passed and failed cases, bugs discovered, severity, and recommended
fixes.
```
Then: `Yes, go ahead` (to fix).

### E2. Security audit
```text
You are a senior application security engineer specializing in production web applications.

CONTEXT:
Audit the current project using PRD.md, ARCHITECTURE.md, DATABASE.md, API.md, the implementation
plan and AGENTS.md.

TASK:
Perform a security audit and fix vulnerabilities you find.

Check:
• Authentication and authorization
• Secrets and environment variables
• API and database access
• Input validation and sanitization
• Injection and XSS risks
• CSRF where applicable
• File uploads
• Rate limiting and abuse
• Sensitive data exposure
• Dependencies
• Error handling and logging
• Client/server trust boundaries

RULES:
Do not weaken functionality or security controls to hide issues. Do not expose secrets. Prioritize
exploitable and high-impact issues first. Make fixes minimal and compatible with the existing
architecture.

OUTPUT:
On top of the test fixes, report findings by severity, fixes implemented, tests performed, and any
risks that remain.
```

### E3. Code review
```text
You are a senior software engineer reviewing a production codebase before release.

CONTEXT:
Review the current implementation against PRD.md, DESIGN.md, ARCHITECTURE.md, DATABASE.md, API.md
and AGENTS.md.

TASK:
Perform a thorough code review for:
• Architecture violations
• Bugs and incorrect logic
• Duplicate or dead code
• Poor abstractions
• Overly complex code
• Inconsistent patterns
• Unnecessary dependencies
• Poor error handling
• Maintainability issues
• Technical debt
• Performance concerns

Fix issues that are clearly justified and safe to change.

RULES:
Do not rewrite working code merely for style. Preserve behavior and follow existing architecture.
Do not introduce unnecessary abstractions or dependencies. Test important changes.

OUTPUT:
Report critical findings, refactoring performed, files changed, tests run and remaining technical
debt.
```

### E4. Performance
```text
I also want you to look for some caching mechanism and to improve the website's overall speed.
```

---

## 1.7 Stage F: Release and operations

### F1. Production readiness (DevOps)
```text
You are a senior DevOps engineer experienced in deploying secure production applications.

CONTEXT:
Follow ARCHITECTURE.md, API.md, DATABASE.md and AGENTS.md.

TASK:
Grab these opportunities and prepare this application for production deployment.

Configure and verify:
• Production build
• Hosting/deployment environment
• Environment variables and secrets
• Production database
• Database migrations
• Domain and HTTPS where applicable
• CORS and production URLs
• Build/start commands
• Error handling
• Required external services
• Health checks
• Production configuration

RULES:
Never commit secrets or use development credentials in production. Do not destroy existing data.
Verify the production build before deployment. Follow the architecture's deployment strategy and
flag anything requiring manual approval.

OUTPUT:
Deploy or prepare the deployment, verify it, and report configuration, environment variables
required, migration status, deployment URL/status and any remaining manual steps.
```

### F2. Secrets without leaking them
```text
Generate me APP_SECRET and CRON_SECRET - give me the terminal command.
```
(The answer: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))" | Set-Clipboard`; never paste the value back into chat.)

### F3. Status updates the agent can act on
- `I have set the env variables in Vercel.`
- `I pushed the commits - CI is running. I also created the Supabase DB and added the DIRECT_URL_PROD secret in GitHub. Waiting for CI to go green.`
- `I have already set APP_URL to [production domain].`
- `Error in deployment to PROD for the first time` + the full Vercel build log.
- `Done adding the URL to Vercel and it was successfully added.` · `I made those configurations at the DNS level / Vercel end.`
- `What about the production deployment which failed?`
- `I think now it is deployed to PROD. What should I test first, and what other things should work in prod?`

---

## 1.8 Stage G: After launch

### G1. Debugging with logs
```text
"AI is paused, so the profile can't be read now. Try again later or skip this step." - why?
```
followed by the redacted JSON log lines (`ai_invalid_output` attempt 1 and 2, `profile_import_failed`, the 502 request line). Logs carry no secrets or content by design, so they can be pasted.

### G2. Behaviour bugs described as the user sees them
```text
Even though I say my office starts at 11 am and I wake at 8 am, Plan my day always starts at 6.
```
```text
If I add a morning workout, the task gets added somewhere in my deep work. It should know where to
add the block as per the timings decided.
```
```text
If I click "Re-plan with AI", at least it should properly plan with AI.
```
```text
Got an issue: I get this screen most of the time (not every time), mostly in Settings and its
sub-screens like Profile, About etc. [screenshot]
```

### G3. Pending items and the next big idea (thinking only)
```text
What pending items are there? And what enhancements can we think of for PLOS, considering each
module, to better help me reach my goals? I want PLOS AI to automatically create my goals,
routines and daily tasks - it should drive my life: do this at this time to improve my life.
What would you suggest? Just think it through - don't make any changes.
```
Then:
```text
1. Draft these ideas into Ideas.md with status New or Backlog.
2. I have moved to production and added [production domain] as the production URL (you can check).
3. Portkey is set up and used in production.
4. We have done the security review.
5. Pending: setting up tracking for the 8-week success metrics.
```

### G4. Generic feature-implementation template
Use this for any single approved feature after launch.
```text
You are a senior full-stack engineer working inside an existing production codebase.

CONTEXT:
Follow PRD.md, DESIGN.md, ARCHITECTURE.md, DATABASE.md, API.md and AGENTS.md. Implement only this
approved task:

[TASK / FEATURE]

TASK:
First inspect the relevant existing code and dependencies. Briefly determine the implementation
approach, then implement the feature completely.

Requirements:
• Follow existing architecture and design system
• Reuse existing components/utilities
• Handle loading, empty, success and error states
• Validate inputs and enforce authorization
• Update database/API code when required
• Add or update relevant tests
• Keep changes focused

RULES:
Do not rewrite unrelated code or introduce unnecessary dependencies. Do not silently change
requirements. If a blocking ambiguity exists, stop and ask.

OUTPUT:
Implement, test, and report changed files, tests performed, and any remaining issues.
```
Example `[TASK / FEATURE]` used: an AI-written daily briefing ("Hey [Name], your day plan looks like this; you have 8 tasks pending, 2 are very important; exercise at [time]; call [family member] at [time]; book [appointment]. Do you have additional tasks? If yes, only then show the task form.").

### G5. Hosting incident
```text
I got this message from Vercel: "Paused … for Fluid Active CPU. Your team exceeded the Hobby fair
use limits. This pause ends on [date]."
```
```text
Any quick plan to bring up [my other apps] and the PLOS app?
```
```text
Getting error: relation cron.job doesn't exist.
```

---

## 1.9 Utility prompts

| Purpose | Prompt |
|---|---|
| Compare with another product | `Check this GitHub repo, summarise what it actually does, compare it with our PLOS - what it includes and what not - and show its strengths compared to ours: [repo URL]` |
| Capture ideas | `Create Ideas.md and note down all these ideas you suggested.` |
| Locate infrastructure | `Can you tell me where the database is located?` · `I added something in .env.production.local - check it silently and see where it's hosted.` · `It is hosted at Neon - which is better now, Supabase or Neon, and what should be our next steps?` |
| Screenshots | `Create the app screenshots of all the pages.` |
| Run locally | `Can you open PLOS here for testing? … Run it locally, not on stage.` |
| Commit/push | `Commit and push the changes.` · `I merged with main, now what's next?` |
| Playbook (this file) | `Go to each session and check what we've done … make a few documents with the prompts I used, the activities and the decisions - basically a playbook to recreate this application using Claude.` |
