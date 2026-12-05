"""Understand the student's project first, then ask about it. Exactly 2 AI calls per new viva:

  Step 1  github_reader.read_overview  -> file tree + README + manifests (no code yet)
          llm.understand_repo          -> what the project is: summary, type, stack, features, key flows,
                                          and the (max 8) files that best show them
  Step 2  github_reader.fetch_files    -> only those chosen files, ~150 lines each
          llm.generate_questions       -> 5 questions about THIS project's own features and flows

Only the understanding (no code) is saved on the viva session. The code is used for one call and dropped.
Errors are passed up unchanged (GitHubError / AIError) so app.py can show the right Retry page."""
import github_reader
import llm


def start_viva(repo_url):
    """-> (project, questions). Raises github_reader.GitHubError or llm.AIError."""
    overview = github_reader.read_overview(repo_url)
    project = llm.understand_repo(repo_url, overview)
    files = github_reader.fetch_files(repo_url, project["files_to_read"], overview)
    return project, llm.generate_questions(repo_url, files, project)


def files_for(sess):
    """Code for the student extras (Trace the flow, Practice): the files step 1 chose for this session,
    or, for older sessions without an understanding, the first code files of the repo."""
    project = sess.project()
    if project and project.get("files_to_read"):
        return github_reader.fetch_files(sess.repo_url, project["files_to_read"])
    return github_reader.fetch_repo_files(sess.repo_url)
