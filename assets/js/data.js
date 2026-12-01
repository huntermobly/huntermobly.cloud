/* =========================================================
   Site content — edit this file to change what the page shows.
   No build step: just save and refresh.
   ========================================================= */
window.SITE_DATA = {
  /* GitHub username whose public repos are loaded live.
     If the API is unreachable / rate-limited, FALLBACK_REPOS is used. */
  githubUser: "huntermobly",
  reposPerPage: 6,

  /* ---- Products (SAMPLE CONTENT — replace with your real products) ---- */
  products: [
    { name: "Sentinel EDR", category: "Endpoint", icon: "shield", badge: "Flagship",
      tagline: "Behaviour-based endpoint detection & response with automated rollback.",
      features: ["Kernel telemetry", "Ransomware rollback", "MITRE ATT&CK mapping"], tier: "Enterprise" },
    { name: "PacketHound", category: "Network", icon: "network", badge: "New",
      tagline: "Lightweight network traffic analyser that flags C2 beacons and lateral movement.",
      features: ["JA3/JA4 fingerprinting", "Beacon detection", "PCAP export"], tier: "Pro" },
    { name: "CloudWarden", category: "Cloud", icon: "cloud",
      tagline: "Continuous posture management for AWS, Azure and GCP misconfigurations.",
      features: ["CIS benchmarks", "IAM drift alerts", "IaC scanning"], tier: "Pro" },
    { name: "KeyVault IAM", category: "Identity", icon: "key",
      tagline: "Zero-trust identity gateway with phishing-resistant MFA and session policies.",
      features: ["FIDO2 / Passkeys", "Conditional access", "SSO (SAML/OIDC)"], tier: "Enterprise" },
    { name: "ThreatLens", category: "Threat Intel", icon: "eye", badge: "Beta",
      tagline: "Aggregates IOC feeds and enriches alerts with actor and campaign context.",
      features: ["STIX/TAXII", "IOC enrichment API", "Actor profiles"], tier: "Pro" },
    { name: "VulnRadar", category: "AppSec", icon: "radar",
      tagline: "Developer-first SAST + dependency scanning that runs in CI in seconds.",
      features: ["SBOM generation", "CVE prioritisation", "GitHub Actions"], tier: "Free / Pro" },
    { name: "HoneyGrid", category: "Network", icon: "grid",
      tagline: "Deploy deceptive honeypots across your network to catch intruders early.",
      features: ["SSH/HTTP/SMB decoys", "Attacker replay", "SIEM forwarding"], tier: "Pro" },
    { name: "LogForge SIEM", category: "Cloud", icon: "terminal",
      tagline: "Cost-efficient log pipeline with detection-as-code and Sigma rule support.",
      features: ["Sigma rules", "100+ integrations", "Hot/cold storage"], tier: "Enterprise" }
  ],

  /* ---- Capabilities strip ---- */
  capabilities: [
    { title: "Offensive Security", text: "Pentest tooling, recon and exploit research.", icon: "terminal" },
    { title: "Blue Team", text: "Detection engineering and incident response.", icon: "shield" },
    { title: "Cloud Native", text: "Posture, workload and identity protection.", icon: "cloud" },
    { title: "Open Source", text: "Community-driven tools, MIT/Apache licensed.", icon: "code" }
  ],

  /* ---- Fallback repos (shown if GitHub API fails; SAMPLE CONTENT) ---- */
  fallbackRepos: [
    { name: "recon-kit", description: "Modular subdomain & asset discovery toolkit for bug bounty recon.", language: "Python", stars: 0, forks: 0, topics: ["recon", "osint", "bugbounty"] },
    { name: "log-sentry", description: "Parse auth logs and alert on brute-force and impossible-travel events.", language: "Go", stars: 0, forks: 0, topics: ["blue-team", "detection"] },
    { name: "cloud-audit", description: "CLI to audit AWS accounts against CIS benchmarks.", language: "Python", stars: 0, forks: 0, topics: ["aws", "cloud-security"] },
    { name: "yara-rules", description: "Curated YARA rules for commodity malware families.", language: "YARA", stars: 0, forks: 0, topics: ["malware", "yara"] },
    { name: "web-fuzzer", description: "Fast async HTTP fuzzer with smart wordlists.", language: "Rust", stars: 0, forks: 0, topics: ["fuzzing", "appsec"] },
    { name: "ctf-writeups", description: "Write-ups and scripts from CTF competitions.", language: "Shell", stars: 0, forks: 0, topics: ["ctf", "pwn"] },
    { name: "phish-detect", description: "ML-assisted phishing URL classifier with a browser extension.", language: "JavaScript", stars: 0, forks: 0, topics: ["phishing", "ml"] },
    { name: "huntermobly.cloud", description: "This website — Tailwind + GSAP, zero build step.", language: "HTML", stars: 0, forks: 0, topics: ["portfolio"] }
  ]
};
