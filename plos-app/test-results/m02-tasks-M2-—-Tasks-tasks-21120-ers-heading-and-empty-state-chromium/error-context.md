# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m02-tasks.spec.ts >> M2 — Tasks >> tasks page renders heading and empty state
- Location: e2e\m02-tasks.spec.ts:8:7

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Tearing down "context" exceeded the test timeout of 30000ms.
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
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
          - generic [ref=e147]:
            - heading "Tasks" [level=1] [ref=e148]
            - button "New task" [ref=e149] [cursor=pointer]:
              - img [ref=e150]
              - text: New task
          - generic [ref=e151]:
            - button "Today" [ref=e152] [cursor=pointer]
            - button "Week" [ref=e153] [cursor=pointer]
            - button "Overdue" [ref=e154] [cursor=pointer]
            - button "Inbox" [ref=e155] [cursor=pointer]
            - button "All" [ref=e156] [cursor=pointer]
            - button "Done" [ref=e157] [cursor=pointer]
          - generic [ref=e158]:
            - generic [ref=e159]:
              - img
              - textbox "Search tasks…" [ref=e160]
            - combobox [ref=e161]:
              - option "All priorities" [selected]
              - option "P1 only"
              - option "P2 only"
              - option "P3 only"
              - option "P4 only"
  - region "Notifications alt+T"
  - alert [ref=e168]
```