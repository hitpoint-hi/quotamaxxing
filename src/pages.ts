export const pages = {
  "/": {
    title: "Coding playbooks",
    description:
      "Copy-ready prompts and multi-agent playbooks for turning spare coding quota into permanent codebase improvements.",
  },
  "/submit": {
    title: "Submit a playbook",
    description:
      "Share a coding playbook with QuotaMaxxing. Prepare a JSON file for review on GitHub.",
  },
  "/privacy": {
    title: "Privacy",
    description:
      "How QuotaMaxxing handles analytics, browser storage, web requests and GitHub submissions.",
  },
  "/terms": {
    title: "Terms",
    description:
      "Terms for using QuotaMaxxing playbooks, reviewing agent output and crediting original sources.",
  },
};

export const legal = {
  "/privacy": {
    heading: "Privacy",
    updated: "December 27, 2026",
    sections: [
      {
        heading: "Web analytics",
        text: "We use Cloudflare Web Analytics on quotamaxxing.dev to see aggregate statistics on page views, referrers, device types and countries. Cloudflare measures traffic without cookies. We use no advertising trackers or cross-site tracking cookies and do not build personal profiles.",
      },
      {
        heading: "Hosting and delivery",
        text: "Our hosting and CDN providers may temporarily process standard edge logs to deliver the site and prevent abuse. These logs can include your IP address, the requested path and your browser's user agent.",
      },
      {
        heading: "What stays on your device",
        text: "We use your browser's localStorage only for theme (your color theme preference), plan (your Burn Plan selection), and an ephemeral qm:copy-token key that coordinates clipboard copies across open tabs. The qm:copy-token key holds only a temporary timestamp and random token with no prompt or clipboard text, and it is cleared when the copy finishes. Clear site data to remove all stored keys, including a token left behind if a tab closes mid-copy. Filters and the open playbook appear in shared URLs. Avoid entering sensitive information in search.",
      },
      {
        heading: "Links and submissions",
        text: "Submission drafts stay in memory. Opening a GitHub draft sends the prefilled fields to GitHub and may save them in your browser history. Copy buttons write to your clipboard. QuotaMaxxing does not run prompts or send them to an AI service. External sites receive your request when you follow their links and have their own privacy policies.",
      },
    ],
  },
  "/terms": {
    heading: "Terms of use",
    sections: [
      {
        heading: "Using a playbook",
        text: "QuotaMaxxing prompts are starting points. Read each one before use. Only run tasks on systems you can change. Review generated changes and test them before merging. Burn sizes are estimates. You control your agent permissions, usage and costs.",
      },
      {
        heading: "Sources and results",
        text: "Community templates adapt ideas from the linked posts. The original authors retain their rights to quoted material. Engagement figures reflect the research snapshot. A source link does not imply endorsement. Results vary by model and project.",
      },
    ],
  },
};
