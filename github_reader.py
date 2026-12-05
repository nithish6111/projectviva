"""Read a PUBLIC GitHub repo through the REST API (no login).
Two-step reading, so questions come from what the project actually is:
  1. read_overview(url): the file tree (paths only), the README and the manifest files (requirements.txt,
     package.json, ...). The AI reads this to understand the project and to pick the files worth asking about.
  2. fetch_files(url, paths, overview): only those chosen files, ~150 lines each.
Limits: 8s timeout per request, max 8 code files, ~150 lines per file.
The code is passed to the LLM for one call and is NEVER stored."""
import json
import os
import re

import requests

TIMEOUT = 8
MAX_FILES = 8
MAX_LINES = 150
MAX_FILE_BYTES = 200_000   # skip huge files (bundles, lock files)
MAX_TREE = 400             # paths sent to the AI in step 1 (big repos are cut, shallow paths first)
README_LINES = 120
MANIFEST_LINES = 60
MAX_MANIFESTS = 4
# Files that say which language, framework and libraries the project uses.
MANIFESTS = ("requirements.txt", "package.json", "pyproject.toml", "pom.xml", "build.gradle", "build.gradle.kts",
             "go.mod", "cargo.toml", "pubspec.yaml", "composer.json", "gemfile", "setup.py", "environment.yml",
             "cmakelists.txt", "project.godot")
# Paths that are never the student's own code (dependencies, build output, media, lock files).
JUNK_DIRS = ("node_modules/", "dist/", "build/", "vendor/", ".git/", "__pycache__/", ".venv/", "venv/",
             ".idea/", ".vscode/", "site-packages/", ".next/", "target/")
JUNK_EXT = (".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".lock", ".map", ".woff", ".woff2", ".ttf", ".pdf",
            ".mp3", ".wav", ".ogg", ".mp4", ".zip", ".gz", ".jar", ".class", ".pyc", ".exe", ".dll", ".so",
            ".bin", ".pt", ".pkl", ".h5", ".onnx", ".csv", ".parquet", ".min.js", ".min.css")


class GitHubError(Exception):
    """Any problem reading the repo: bad URL, private repo, rate limit, timeout."""


def parse_repo_url(url):
    m = re.match(r"^https?://(?:www\.)?github\.com/([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", (url or "").strip())
    if not m:
        raise GitHubError("Please paste a URL like https://github.com/owner/repo")
    return m.group(1), m.group(2)


def _headers(use_token=True):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "ProjectViva"}
    token = (os.getenv("GITHUB_TOKEN") or "").strip().strip('"').strip("'")
    if use_token and token:  # optional, only raises the rate limit
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _is_junk(path):
    p = path.lower()
    return any(d in p for d in JUNK_DIRS) or p.endswith(JUNK_EXT) or p.rsplit("/", 1)[-1] == "package-lock.json"


def _raw(owner, repo, path, max_lines):
    """One file's first `max_lines` lines, or None if GitHub did not return it.
    A Jupyter notebook (.ipynb) is JSON: keep only its code cells, so the lines are real code, not metadata."""
    r = requests.get(f"https://raw.githubusercontent.com/{owner}/{repo}/HEAD/{path}",
                     headers={"User-Agent": "ProjectViva"}, timeout=TIMEOUT)
    if r.status_code != 200:
        return None
    text = r.text
    if path.lower().endswith(".ipynb"):
        try:
            cells = json.loads(text).get("cells", [])
            text = "\n\n".join("".join(c.get("source", [])) for c in cells if c.get("cell_type") == "code")
        except ValueError:
            return None
    return "\n".join(text.splitlines()[:max_lines])


def read_overview(url):
    """Step 1 input: {'owner','repo','tree': [paths], 'readme': text, 'manifests': [{'path','content'}]}.
    Raises GitHubError."""
    owner, repo = parse_repo_url(url)
    try:
        r = requests.get(f"https://api.github.com/repos/{owner}/{repo}/git/trees/HEAD?recursive=1",
                         headers=_headers(), timeout=TIMEOUT)
        if r.status_code == 401:  # bad or expired GITHUB_TOKEN: public repos still read without it
            r = requests.get(f"https://api.github.com/repos/{owner}/{repo}/git/trees/HEAD?recursive=1",
                             headers=_headers(use_token=False), timeout=TIMEOUT)
        if r.status_code in (403, 429) and r.headers.get("X-RateLimit-Remaining") == "0":
            raise GitHubError("GitHub's hourly limit for this server is used up. Wait a few minutes, or ask your "
                              "trainer to set GITHUB_TOKEN on the server")
        if r.status_code == 404:
            raise GitHubError("GitHub returned 404: check the repo link and that the repo is public")
        if r.status_code != 200:
            raise GitHubError(f"GitHub returned {r.status_code}")
        tree = [t["path"] for t in r.json().get("tree", []) if t.get("type") == "blob"
                and t.get("size", 0) < MAX_FILE_BYTES and not _is_junk(t["path"])]
        if not tree:
            raise GitHubError("No readable source files found")
        # Big repo: keep the shallowest paths first, so the top-level structure is always visible.
        tree = sorted(tree, key=lambda p: (p.count("/"), p))[:MAX_TREE]
        readme_path = next((p for p in tree if p.count("/") == 0 and p.lower().startswith("readme")), None)
        readme = _raw(owner, repo, readme_path, README_LINES) if readme_path else None
        manifests = []
        for p in tree:
            if p.rsplit("/", 1)[-1].lower() in MANIFESTS and p.count("/") <= 2 and len(manifests) < MAX_MANIFESTS:
                text = _raw(owner, repo, p, MANIFEST_LINES)
                if text:
                    manifests.append({"path": p, "content": text})
        return {"owner": owner, "repo": repo, "tree": sorted(tree), "readme": readme or "", "readme_path": readme_path,
                "manifests": manifests}
    except requests.RequestException as exc:
        raise GitHubError(f"Could not reach GitHub: {exc.__class__.__name__}") from exc


def fetch_files(url, paths, overview=None):
    """Step 2 input: [{'path','content'}] for the chosen paths (max 8, ~150 lines each). Raises GitHubError.
    `overview` (from read_overview) is optional; it only saves re-parsing the URL."""
    owner, repo = (overview["owner"], overview["repo"]) if overview else parse_repo_url(url)
    files = []
    try:
        for p in paths[:MAX_FILES]:
            text = _raw(owner, repo, p, MAX_LINES)
            if text:
                files.append({"path": p, "content": text})
    except requests.RequestException as exc:
        raise GitHubError(f"Could not reach GitHub: {exc.__class__.__name__}") from exc
    if not files:
        raise GitHubError("No readable source files found")
    return files


def fetch_repo_files(url):
    """Older sessions (made before the project-understanding step) have no chosen files: read the README,
    the manifests and the first code files of the tree instead. Returns [{'path','content'}]."""
    ov = read_overview(url)
    code = [p for p in ov["tree"] if p.endswith((".py", ".js", ".ts", ".jsx", ".tsx", ".java", ".go", ".rs", ".cs",
                                                 ".cpp", ".c", ".kt", ".dart", ".rb", ".php", ".gd", ".ipynb"))]
    return fetch_files(url, sorted(code, key=lambda p: p.count("/"))[:MAX_FILES], ov)
