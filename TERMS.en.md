# CourseWatch Project Terms

[简体中文](TERMS.md) · **English**

Updated: 2026-12-31. CourseWatch software is distributed under [GPLNC-1.0](LICENSE). This document describes operation, third-party rules and risks; it does not impose additional terms on GPLNC-1.0 rights. See the [historical licensing notice](docs/legal/HISTORICAL_RELICENSING.md).

Definitions: “Project” means the original CourseWatch code, documentation and applications provided by the maintainer. “User” means an individual or organization that downloads, installs, runs, modifies or redistributes the Project. “Learning Platform” means a third-party educational website to which the Project connects or provides a link. “Platform Data” means courses, homework, exams, dates, times, statuses and related content read from a Learning Platform, excluding personal schedules created by the User.

## 1. Data Sources

1.1 The Project reads Learning Platform pages and list responses normally loaded by those pages, using list URLs configured by the User and a login session belonging to the User or used with authorization. It parses, aggregates and caches the data and records changes. Platform access may require login, CAPTCHA or other manual verification. The Project does not guarantee access to all courses, pages of results or tasks.

1.2 Platform Data is provided and updated by the respective platform. Page changes, expired sessions, network conditions, parsing rules and cached data may cause omissions, delays, duplicates or errors in the content displayed by the Project. Official notices from the Learning Platform, instructors and institution govern homework requirements, submission results, exam arrangements and deadlines.

1.3 Personal schedules, notes, importance flags and personal completion statuses are created or modified locally by the User. Marking a task complete in CourseWatch does not constitute submission to a Learning Platform or replace official confirmation of submission.

1.4 The Project displays items in its main window, system notifications and menu bar task preview. System notifications may include task names, courses, and start and end times. The menu bar preview displays up to six incomplete items and their times; it does not constitute a complete task list or an official notice.

## 2. Copyrighted Data and Personal Information

2.1 Reading, caching or displaying Platform Data does not grant the Project copyright or other rights in that data. Users must process such data within the scope of their own studies or other authorization. They must not publicly distribute exam questions, course materials, other individuals' personal information or other protected content without permission.

2.2 Users must protect account passwords, cookies, session snapshots, separate browser profile directories and exported files. Information submitted with issue reports must be redacted first. Login sessions, keys and complete databases must not be uploaded publicly. See the [Privacy and Data Notice](PRIVACY.md) for storage, network access and data removal details.

2.3 Data that is no longer needed should be removed according to its purpose and applicable rules. Removing local data does not revoke platform login sessions or make unauthorized collection or distribution lawful. The Project provides no rule under which storing or using data for no more than 24 hours grants authorization.

2.4 System notifications may display item information on a locked screen or during screen sharing. Menu bar previews and icon hover text may also be visible to people nearby or participating in screen sharing. Closing the main window does not automatically clear existing notifications or stop menu bar display. Users may adjust macOS notification and preview settings and close a pinned menu bar panel as needed. To stop the application from running in the background, select “Quit CourseWatch.”

## 3. Learning Platform Names and Marks

3.1 Platform names, abbreviations and icons in the Project are used solely to identify the corresponding websites. They do not indicate that the Project is operated by an institution or platform, is authorized to act as its agent, or is recommended or endorsed by it.

3.2 Rights holders who object to the use of a platform name or mark may contact the maintainer through the Project's public feedback channel or the channel through which the test package was supplied. They should identify the relevant rights and specific content. The maintainer will review the matter and handle it under applicable rules.

## 4. Use of Third-Party Resources

4.1 Third-party software and assets used by the Project remain subject to their original terms. Sources and licensing information are listed in the [Third-Party Notices](THIRD_PARTY_NOTICES.md) and license files included with the distribution. The Project's license and these Terms do not cover third-party content that the Project has no authority to license.

4.2 Public availability, attribution or a removal request channel does not establish authorization to redistribute content. Anyone distributing the Project or a modified version must verify the basis for using included software, assets and Platform Data, and retain applicable copyright, license and attribution notices.

## 5. Beta Status and Disclaimer

5.1 The current version is intended to test task collection, personal schedules and notifications. It may have incomplete task collection, incorrect dates, times or statuses, delayed or missing notifications, expired sessions, data loss and compatibility issues. Continued availability, complete collection, successful reminder delivery and long-term maintenance are not guaranteed.

5.2 Users must independently verify homework, exams and deadlines, retain other reminder methods, and back up important items before upgrading or removing data. CourseWatch must not be used as the sole source of reminders. Completion marks within the application must not be treated as proof of submission to a platform.

5.3 To the extent permitted by applicable law and unless otherwise agreed in writing, the Project is provided on an “as is” basis. Liability for missed homework, missed exams, effects on grades or academic progress, account restrictions, data loss or other losses arising from use of, or inability to use, the Project is governed by [GPLNC-1.0 Sections 15–17](LICENSE) and applicable law. Specific risks and the scope of liability are described in the [Beta Use Notice and Disclaimer](DISCLAIMER.md).

5.4 These Terms do not exclude or limit liability that cannot lawfully be excluded or limited, including liability for personal injury where exclusion is prohibited, liability for property loss caused by intentional misconduct or gross negligence where exclusion is prohibited, or other statutory rights.

5.5 After the main window is closed or minimized, the application may continue running in the menu bar and perform monitoring and reminders according to its configuration. Suspending main-window rendering does not stop the background service. “Pause monitoring” in the menu bar does not quit the application or disable all reminders. Immediate reminders are unavailable while the computer is asleep or powered off, or after the application exits. Acceptance of a notification by the system does not mean the User has seen it.

## 6. Platform Rules and Experimental Features

6.1 The Project must not be used in violation of applicable laws or regulations. Users must comply with institutional rules and Learning Platform terms of service. Ownership of an account does not necessarily mean that the platform permits automated access. Connections must be stopped where such access is not permitted.

6.2 The software license does not grant access to third-party accounts or permission to bypass platform controls, automate coursework or collect restricted data. Verify applicable law, institutional rules, course requirements and platform terms before running automation in a real course. Test using local mock pages or an environment you control.

6.3 Experimental features are off by default, require separate confirmation for each platform, and must be started separately. Chapter or unit practice is filled and submitted automatically only after enabling practice auto-submission. Chaoxing video pop-up questions enumerate options and make actual submissions without a model, independently of the practice auto-submission and playback chapter-test switches. Unipus simulates mouse activity on entry to a study page and every five minutes thereafter, and automatically confirms identified ordinary inactivity prompts when they appear. Normal-speed playback, native controls and the absence of constructed study-time reports do not establish permission for automation. The official site may still create study or completion records, which do not prove personal participation. Recognized exams and assessments are excluded; unknown pages, identity checks or uncertain results pause the process. Full behavior, data transfers and local retention are described in the [Experimental Feature Purpose and Automation Boundaries](docs/legal/AUTOMATION_BOUNDARIES.md) (Chinese), DISCLAIMER.md and PRIVACY.md.

6.4 Automation may trigger verification, rate limits, changes to study records or grades, account restrictions, API fees or data loss. Liability is determined by applicable law; this notice does not exclude liability that cannot legally be excluded.

## 7. Academic Matters and Platform Rights

7.1 Users should complete homework and exams through the Learning Platform and independently confirm successful submission. Where CourseWatch differs from an official notice, the official notice governs. Redacted reproduction details may be reported to the maintainer.

7.2 Users must respect rights in course content, exam questions and platform software. The Project's license must not be treated as authorization to copy, sell or publicly distribute third-party content.

## 8. License and Redistribution

8.1 GPLNC-1.0 grants no rights to Anthropic or other Excluded Parties. Licensees must not submit covered material to Claude, Claude Code or other tools or services excluded under Section 13. Conveying binaries requires making the Corresponding Source available as provided in GPLNC-1.0 Section 6. Retain notices and identify modifications as required by applicable licenses.

8.2 The [historical licensing notice](docs/legal/HISTORICAL_RELICENSING.md) covers prior versions without revoking earlier grants. Third-party components retain their own terms.

## 9. Notices and Feature Confirmation

9.1 The [Beta Disclaimer](DISCLAIMER.md) and [Privacy and Data Notice](PRIVACY.md) describe risks and data handling. Reading or accepting these notices is not a condition for exercising GPLNC-1.0 rights.

9.4 Experimental features retain a separate enablement confirmation. The notice versions are `2026-12-14.1` for Chaoxing and `2026-12-14.u1` for Unipus. Earlier versions require confirmation again; model settings and keys are retained. For each platform and notice version, the local database stores the latest confirmation time and acknowledgement text without automatically uploading them. These records contain no identity or platform authorization evidence, do not establish compliant use, and do not replace adequate notice of important terms. Storage, backups and deletion are described in PRIVACY.md.

Questions about these Terms or beta versions may be directed to the maintainer through the Project's public feedback channel or the original channel through which the test package was supplied. Do not include account credentials or unredacted personal data in public feedback.
