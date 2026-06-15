# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m12-chat.spec.ts >> M12.H — UI flow on /chat >> composer sends a message and persists across reload
- Location: e2e\m12-chat.spec.ts:855:7

# Error details

```
TimeoutError: page.waitForURL: Timeout 15000ms exceeded.
=========================== logs ===========================
waiting for navigation until "load"
============================================================
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e2]:
    - complementary [ref=e3]:
      - link "P PLOS Life OS" [ref=e4] [cursor=pointer]:
        - /url: /dashboard
        - generic [ref=e5]: P
        - generic [ref=e6]: PLOS
        - generic [ref=e7]: Life OS
      - navigation [ref=e8]:
        - generic [ref=e9]:
          - paragraph [ref=e10]: Overview
          - list [ref=e11]:
            - listitem [ref=e12]:
              - link "Dashboard" [ref=e13] [cursor=pointer]:
                - /url: /dashboard
                - img [ref=e14]
                - generic [ref=e19]: Dashboard
            - listitem [ref=e20]:
              - link "Daily Planning" [ref=e21] [cursor=pointer]:
                - /url: /planning
                - img [ref=e22]
                - generic [ref=e24]: Daily Planning
            - listitem [ref=e25]:
              - link "PLOS Chat" [ref=e26] [cursor=pointer]:
                - /url: /chat
                - img [ref=e27]
                - generic [ref=e29]: PLOS Chat
            - listitem [ref=e30]:
              - link "Backlog" [ref=e31] [cursor=pointer]:
                - /url: /backlog
                - img [ref=e32]
                - generic [ref=e34]: Backlog
        - generic [ref=e35]:
          - paragraph [ref=e36]: Do
          - list [ref=e37]:
            - listitem [ref=e38]:
              - link "Projects" [ref=e39] [cursor=pointer]:
                - /url: /projects
                - img [ref=e40]
                - generic [ref=e42]: Projects
            - listitem [ref=e44]:
              - link "Tasks" [ref=e45] [cursor=pointer]:
                - /url: /tasks
                - img [ref=e46]
                - generic [ref=e49]: Tasks
            - listitem [ref=e51]:
              - link "Ideas" [ref=e52] [cursor=pointer]:
                - /url: /ideas
                - img [ref=e53]
                - generic [ref=e55]: Ideas
        - generic [ref=e57]:
          - paragraph [ref=e58]: Grow
          - list [ref=e59]:
            - listitem [ref=e60]:
              - link "Goals" [ref=e61] [cursor=pointer]:
                - /url: /goals
                - img [ref=e62]
                - generic [ref=e66]: Goals
            - listitem [ref=e68]:
              - link "Habits" [ref=e69] [cursor=pointer]:
                - /url: /habits
                - img [ref=e70]
                - generic [ref=e75]: Habits
            - listitem [ref=e77]:
              - link "Learning" [ref=e78] [cursor=pointer]:
                - /url: /learning
                - img [ref=e79]
                - generic [ref=e82]: Learning
        - generic [ref=e84]:
          - paragraph [ref=e85]: Life
          - list [ref=e86]:
            - listitem [ref=e87]:
              - link "Health" [ref=e88] [cursor=pointer]:
                - /url: /health
                - img [ref=e89]
                - generic [ref=e92]: Health
            - listitem [ref=e94]:
              - link "Finance" [ref=e95] [cursor=pointer]:
                - /url: /finance
                - img [ref=e96]
                - generic [ref=e99]: Finance
            - listitem [ref=e101]:
              - link "Relations" [ref=e102] [cursor=pointer]:
                - /url: /relations
                - img [ref=e103]
                - generic [ref=e108]: Relations
        - generic [ref=e110]:
          - paragraph [ref=e111]: Reflect
          - list [ref=e112]:
            - listitem [ref=e113]:
              - link "Journal" [ref=e114] [cursor=pointer]:
                - /url: /journal
                - img [ref=e115]
                - generic [ref=e117]: Journal
            - listitem [ref=e118]:
              - link "Reviews" [ref=e119] [cursor=pointer]:
                - /url: /reviews/weekly
                - img [ref=e120]
                - generic [ref=e124]: Reviews
      - link "Settings" [ref=e126] [cursor=pointer]:
        - /url: /settings
        - img [ref=e127]
        - text: Settings
    - generic [ref=e130]:
      - banner [ref=e131]:
        - generic [ref=e133]: Monday, 15th June 2026
        - generic [ref=e134]:
          - generic [ref=e135]:
            - button "WFH" [ref=e136] [cursor=pointer]
            - button "WFO" [ref=e137] [cursor=pointer]
            - button "SATURDAY" [ref=e138] [cursor=pointer]
            - button "SUNDAY" [ref=e139] [cursor=pointer]
          - button "Open command palette" [ref=e140] [cursor=pointer]:
            - img [ref=e141]
            - generic [ref=e143]: Quick…
            - generic [ref=e144]: ⌘K
      - main [ref=e145]:
        - generic [ref=e146]:
          - complementary [ref=e147]:
            - button "New chat" [ref=e149] [cursor=pointer]:
              - img [ref=e150]
              - text: New chat
            - generic [ref=e152]: No conversations yet.
          - generic [ref=e153]:
            - generic [ref=e154]:
              - generic [ref=e155]:
                - generic [ref=e156]: Reply with the single word 'ack'.
                - generic [ref=e157]: PLOS Builder · —
              - generic "PLOS Builder · persona is locked for this chat. Start a new chat to switch." [ref=e158]:
                - img [ref=e159]
                - generic [ref=e162]: Builder
                - img [ref=e163]
            - generic [ref=e167]:
              - generic [ref=e168]:
                - generic [ref=e170]: Reply with the single word 'ack'.
                - img [ref=e172]
              - generic [ref=e175]:
                - generic [ref=e177]: Reply with the single word 'ack'.
                - img [ref=e179]
              - generic [ref=e182]:
                - img [ref=e184]
                - generic [ref=e189]:
                  - img [ref=e190]
                  - generic [ref=e192]: Thinking
            - generic [ref=e197]:
              - generic [ref=e198]:
                - textbox "Talk to PLOS Builder… (Shift+Enter for new line)" [ref=e199]
                - button "Stop" [active] [ref=e200] [cursor=pointer]:
                  - img [ref=e201]
              - generic [ref=e204]: Replies stream live. Press the stop button to interrupt. Feature requests, tasks, goals, ideas, journal moments and personal facts are captured automatically.
  - region "Notifications alt+T"
  - alert [ref=e205]
```

# Test source

```ts
  782 |       expectedKind: "memory",
  783 |       expectedModel: () =>
  784 |         prismaTest().aiMemory.count({ where: { userId: e2eUserId } }),
  785 |     });
  786 |   });
  787 | 
  788 |   test("create_habit → Habit row", async ({ authedRequest, e2eUserId }) => {
  789 |     // KNOWN REGRESSION (open): create_habit action is emitted but the
  790 |     // workModes enum frequently arrives as a string the schema rejects
  791 |     // (e.g. "DEEP_WORK" which isn't a WorkMode value) — parseActionsOnly
  792 |     // silently drops the action, so the Habit row never lands. The prompt
  793 |     // also leaks the conflated "DEEP_WORK mode" wording from older copy.
  794 |     // Pending an extractor cleanup + prompt revision.
  795 |     test.skip(true, "create_habit extractor drops invalid workModes silently");
  796 |     test.slow();
  797 |     if (!(await hasOllama(authedRequest))) test.skip(true, "Ollama not reachable");
  798 |     await probeKind({
  799 |       req: authedRequest,
  800 |       userId: e2eUserId,
  801 |       prompt:
  802 |         "Create a daily habit 'Evening journal review' for DEEP_WORK mode, ritual NIGHT.",
  803 |       expectedKind: "habit",
  804 |       expectedModel: () =>
  805 |         prismaTest().habit.count({ where: { userId: e2eUserId } }),
  806 |     });
  807 |   });
  808 | });
  809 | 
  810 | test.describe("M12.G — Tenant isolation on session endpoints", () => {
  811 |   test("stranger session is invisible via GET/PATCH/DELETE", async ({
  812 |     authedRequest,
  813 |     e2eUserId,
  814 |   }) => {
  815 |     await wipeChatData(e2eUserId);
  816 |     const stranger = await prismaTest().user.create({
  817 |       data: {
  818 |         email: `m12-strangerG-${Date.now()}@test.local`,
  819 |         passwordHash: "x",
  820 |       },
  821 |       select: { id: true },
  822 |     });
  823 |     const strangerSession = await prismaTest().chatSession.create({
  824 |       data: { userId: stranger.id, title: "private" },
  825 |       select: { id: true },
  826 |     });
  827 | 
  828 |     const get = await authedRequest.get(`/api/ai/sessions/${strangerSession.id}`);
  829 |     expect(get.status()).toBe(404);
  830 | 
  831 |     const patch = await authedRequest.patch(`/api/ai/sessions/${strangerSession.id}`, {
  832 |       data: { title: "pwned" },
  833 |     });
  834 |     expect(patch.status()).toBe(404);
  835 | 
  836 |     const del = await authedRequest.delete(`/api/ai/sessions/${strangerSession.id}`);
  837 |     expect(del.status()).toBe(404);
  838 | 
  839 |     // Stranger's row still intact + title unchanged.
  840 |     const still = await prismaTest().chatSession.findUnique({
  841 |       where: { id: strangerSession.id },
  842 |     });
  843 |     expect(still?.title).toBe("private");
  844 | 
  845 |     await prismaTest().chatSession.delete({ where: { id: strangerSession.id } });
  846 |     await prismaTest().user.delete({ where: { id: stranger.id } });
  847 |   });
  848 | });
  849 | 
  850 | test.describe("M12.H — UI flow on /chat", () => {
  851 |   test.beforeEach(async ({ e2eUserId }) => {
  852 |     await wipeChatData(e2eUserId);
  853 |   });
  854 | 
  855 |   test("composer sends a message and persists across reload", async ({
  856 |     authedPage,
  857 |     authedRequest,
  858 |     e2eUserId,
  859 |   }) => {
  860 |     // Drives a real Ollama generation end-to-end through the UI — well
  861 |     // beyond the 90s default budget on llama3.1:8b. Observed: 60-120s.
  862 |     test.setTimeout(240_000);
  863 |     if (!(await hasOllama(authedRequest))) test.skip(true, "Ollama not reachable");
  864 | 
  865 |     await authedPage.goto("/chat");
  866 | 
  867 |     // Type into composer (placeholder is dynamic by persona — match the prefix)
  868 |     const composer = authedPage.getByPlaceholder(/Talk to /i);
  869 |     await expect(composer).toBeVisible();
  870 |     await composer.fill("Reply with the single word 'ack'.");
  871 | 
  872 |     // Click the Send button (title = "Send (Enter)")
  873 |     await authedPage.getByTitle(/^Send \(Enter\)$/).click();
  874 | 
  875 |     // User bubble visible immediately
  876 |     await expect(
  877 |       authedPage.getByText("Reply with the single word 'ack'.", { exact: false }),
  878 |     ).toBeVisible({ timeout: 5_000 });
  879 | 
  880 |     // Wait for the URL to switch to /chat?s=<id> (the route emits the
  881 |     // session frame within the first ~100ms of generation).
> 882 |     await authedPage.waitForURL(/\/chat\?s=/, { timeout: 15_000 });
      |                      ^ TimeoutError: page.waitForURL: Timeout 15000ms exceeded.
  883 | 
  884 |     // Wait for assistant text. The thinking-dots bubble appears first; we
  885 |     // assert on the persisted ASSISTANT row instead of fighting the DOM.
  886 |     await expect
  887 |       .poll(
  888 |         async () => {
  889 |           const sessions = await prismaTest().chatSession.findMany({
  890 |             where: { userId: e2eUserId },
  891 |             include: { messages: true },
  892 |           });
  893 |           const total = sessions.reduce((n, s) => n + s.messages.length, 0);
  894 |           return total;
  895 |         },
  896 |         { timeout: 60_000, intervals: [500, 1_000, 2_000] },
  897 |       )
  898 |       .toBeGreaterThanOrEqual(2);
  899 | 
  900 |     // Reload and ensure the conversation comes back.
  901 |     await authedPage.reload();
  902 |     await expect(
  903 |       authedPage.getByText("Reply with the single word 'ack'.", { exact: false }),
  904 |     ).toBeVisible({ timeout: 10_000 });
  905 |   });
  906 | });
  907 | 
  908 | test.describe("M12.I — Pending-generation polling + composer lock", () => {
  909 |   test.beforeEach(async ({ e2eUserId }) => {
  910 |     await wipeChatData(e2eUserId);
  911 |   });
  912 | 
  913 |   test("session ending on USER shows placeholder, locks composer, recovers when ASSISTANT arrives", async ({
  914 |     authedPage,
  915 |     e2eUserId,
  916 |   }) => {
  917 |     // Pre-seed a session with only a USER message — mimics "user sent a
  918 |     // prompt then closed the tab while the server was still generating".
  919 |     const session = await prismaTest().chatSession.create({
  920 |       data: {
  921 |         userId: e2eUserId,
  922 |         title: "Pending visit",
  923 |         messages: {
  924 |           create: { userId: e2eUserId, role: "USER", content: "Tell me a haiku." },
  925 |         },
  926 |       },
  927 |       select: { id: true },
  928 |     });
  929 | 
  930 |     await authedPage.goto(`/chat?s=${session.id}`);
  931 | 
  932 |     // Placeholder caption visible
  933 |     await expect(
  934 |       authedPage.getByText(/Reply still generating from your previous visit/i),
  935 |     ).toBeVisible({ timeout: 10_000 });
  936 | 
  937 |     // Composer textarea is disabled
  938 |     const composer = authedPage.getByPlaceholder(
  939 |       /Reply still generating.*wait for it to finish/i,
  940 |     );
  941 |     await expect(composer).toBeDisabled();
  942 | 
  943 |     // Send button disabled + tooltip
  944 |     const sendBtn = authedPage.getByTitle(/A reply is still generating/i);
  945 |     await expect(sendBtn).toBeDisabled();
  946 | 
  947 |     // Now insert the ASSISTANT row to simulate the server finishing.
  948 |     await prismaTest().chatMessage.create({
  949 |       data: {
  950 |         sessionId: session.id,
  951 |         userId: e2eUserId,
  952 |         role: "ASSISTANT",
  953 |         content: "Old pond, frog jumps in — splash.",
  954 |       },
  955 |     });
  956 | 
  957 |     // Polling (refetchInterval = 2s) should pick it up within ~5s.
  958 |     await expect(
  959 |       authedPage.getByText("Old pond, frog jumps in — splash."),
  960 |     ).toBeVisible({ timeout: 10_000 });
  961 | 
  962 |     // Placeholder gone + composer re-enabled.
  963 |     await expect(
  964 |       authedPage.getByText(/Reply still generating from your previous visit/i),
  965 |     ).toHaveCount(0);
  966 |     const restored = authedPage.getByPlaceholder(/Talk to /i);
  967 |     await expect(restored).toBeEnabled();
  968 |   });
  969 | });
  970 | 
  971 | test.describe("M12.J — Retry button", () => {
  972 |   test.beforeEach(async ({ e2eUserId }) => {
  973 |     await wipeChatData(e2eUserId);
  974 |   });
  975 | 
  976 |   test("clicking Retry on an assistant bubble re-sends the paired user prompt", async ({
  977 |     authedPage,
  978 |     authedRequest,
  979 |     e2eUserId,
  980 |   }) => {
  981 |     test.slow();
  982 |     if (!(await hasOllama(authedRequest))) test.skip(true, "Ollama not reachable");
```