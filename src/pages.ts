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
      "How QuotaMaxxing handles browser storage, web requests and GitHub submissions.",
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
        heading: "Site data and hosting",
        text: "QuotaMaxxing sets no cookies, loads no third-party scripts or fonts, and runs no analytics or ad trackers. Standard HTTP edge/server logs (such as IP address, path, and user agent) may be temporarily processed by our hosting/CDN provider for delivery and abuse prevention. Theme preference is saved only in your browser's localStorage.",
      },
      {
        heading: "What stays on your device",
        text: "Your burn plan also stays in localStorage. Clear site data to remove it and your theme preference. Filters and the open playbook appear in shared URLs. Avoid entering sensitive information in search.",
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
