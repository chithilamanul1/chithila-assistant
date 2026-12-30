import { z } from "zod";
import { AgentTool } from "../plugin.interface";
import { userRepository } from "../../../db/repositories/user.repository";

export const switchWorkspaceTool: AgentTool = {
  name: "switch_workspace",
  description: "Switches the active workspace context (e.g. 'personal', 'projects', 'work', 'finance') for the admin.",
  adminOnly: true,
  schema: z.object({
    workspace: z.string().describe("Workspace name: 'personal' | 'projects' | 'work' | 'finance'"),
  }),
  execute: async (args, context) => {
    const cleanWorkspace = args.workspace.trim().toLowerCase();
    await userRepository.updateWorkspace(context.user.id, cleanWorkspace);
    return {
      success: true,
      result: {
        message: `Switched active workspace to "${cleanWorkspace}". Notes, tasks, and reminders are now organized in this namespace.`,
        workspace: cleanWorkspace,
      },
    };
  },
};
