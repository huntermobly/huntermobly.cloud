/* =========================================================
   Site content — edit this file to change what the page shows.
   No build step: just save and refresh.
   ========================================================= */
window.SITE_DATA = {
  /* GitHub username whose public repos are loaded live.
     If the API is unreachable / rate-limited, FALLBACK_REPOS is used. */
  githubUser: "huntermobly",
  reposPerPage: 6,

  /* ---- GitHub security repos (source: github-security-links.md) ----
     Each entry is [display name, "owner/repo"] and renders as one block
     linking to https://github.com/owner/repo in a new tab. */
  securityRepos: [
    { category: "Endpoint", icon: "shield", repos: [
      ["osquery", "osquery/osquery"], ["Wazuh", "wazuh/wazuh"], ["Lynis", "CISOfy/lynis"],
      ["Velociraptor", "Velocidex/velociraptor"], ["PEASS-ng", "peass-ng/PEASS-ng"], ["Rubeus", "GhostPack/Rubeus"],
      ["BloodHound", "SpecterOps/BloodHound"], ["Impacket", "fortra/impacket"], ["Empire", "BC-SECURITY/Empire"],
      ["mimikatz", "gentilkiwi/mimikatz"], ["Seatbelt", "GhostPack/Seatbelt"], ["SharpHound", "SpecterOps/SharpHound"] ] },
    { category: "Network", icon: "network", repos: [
      ["Nmap", "nmap/nmap"], ["Wireshark", "wireshark/wireshark"], ["ntopng", "ntop/ntopng"], ["Zeek", "zeek/zeek"],
      ["Suricata", "OISF/suricata"], ["Masscan", "robertdavidgraham/masscan"], ["RustScan", "bee-san/RustScan"],
      ["Bettercap", "bettercap/bettercap"], ["Aircrack-ng", "aircrack-ng/aircrack-ng"], ["NetExec", "Pennyw0rth/NetExec"],
      ["ZMap", "zmap/zmap"], ["Metasploit Framework", "rapid7/metasploit-framework"], ["hcxdumptool", "ZerBea/hcxdumptool"] ] },
    { category: "Cloud", icon: "cloud", repos: [
      ["Prowler", "prowler-cloud/prowler"], ["Kubescape", "kubescape/kubescape"], ["Falco", "falcosecurity/falco"],
      ["Checkov", "bridgecrewio/checkov"], ["kube-bench", "aquasecurity/kube-bench"], ["Pacu", "RhinoSecurityLabs/pacu"],
      ["CloudFox", "BishopFox/cloudfox"], ["ScoutSuite", "nccgroup/ScoutSuite"], ["MicroBurst", "NetSPI/MicroBurst"],
      ["Stormspotter", "Azure/Stormspotter"] ] },
    { category: "Identity", icon: "key", repos: [
      ["PingCastle", "netwrix/pingcastle"], ["Cloudsplaining", "salesforce/cloudsplaining"], ["Monkey365", "silverhack/monkey365"],
      ["Maester", "maester365/maester"], ["Certipy", "ly4k/Certipy"], ["Coercer", "p0dalirius/Coercer"],
      ["kerbrute", "ropnop/kerbrute"] ] },
    { category: "Threat Intel and OSINT", icon: "eye", repos: [
      ["SigmaHQ", "SigmaHQ/sigma"], ["OpenCTI", "OpenCTI-Platform/opencti"], ["MISP", "MISP/MISP"],
      ["YARA-X", "VirusTotal/yara-x"], ["OWASP Amass", "owasp-amass/amass"], ["Subfinder", "projectdiscovery/subfinder"],
      ["theHarvester", "laramies/theHarvester"], ["SpiderFoot", "smicallef/spiderfoot"], ["Sherlock", "sherlock-project/sherlock"],
      ["Photon", "s0md3v/Photon"], ["Recon-ng", "lanmaster53/recon-ng"], ["sn0int", "kpcyrd/sn0int"] ] },
    { category: "AppSec", icon: "radar", repos: [
      ["Trivy", "aquasecurity/trivy"], ["Gitleaks", "gitleaks/gitleaks"], ["Semgrep", "semgrep/semgrep"],
      ["ZAP", "zaproxy/zaproxy"], ["OWASP Dependency-Check", "dependency-check/DependencyCheck"], ["OpenSSF Scorecard", "ossf/scorecard"],
      ["Nuclei", "projectdiscovery/nuclei"], ["sqlmap", "sqlmapproject/sqlmap"], ["ffuf", "ffuf/ffuf"],
      ["Nikto", "sullo/nikto"], ["Dalfox", "hahwul/dalfox"], ["WPScan", "wpscanteam/wpscan"] ] }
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
