
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

interface Env {
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GOOGLE_REFRESH_TOKEN: string;
  BLOG_URL: string;
}

async function getAccessToken(env: Env): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: "refresh_token"
    })
  });

  const data = await response.json() as {
    access_token?: string;
    error_description?: string;
  };

  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || "Google authentication failed");
  }

  return data.access_token;
}

async function blogger(
  env: Env,
  path: string,
  method = "GET",
  body?: unknown
) {
  const token = await getAccessToken(env);

  const response = await fetch(
    `https://www.googleapis.com/blogger/v3${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined
    }
  );

  const data = await response.json() as Record<string, unknown>;

  if (!response.ok) {
    throw new Error(JSON.stringify(data));
  }

  return data;
}

async function getBlogId(env: Env): Promise<string> {
  const data = await blogger(
    env,
    `/blogs/byurl?url=${encodeURIComponent(env.BLOG_URL)}`
  );

  if (!data.id) throw new Error("Blogger blog not found");
  return String(data.id);
}

function createServer(env: Env) {
  const server = new McpServer({
    name: "ITI Rojgar Blogger",
    version: "1.0.0"
  });

  server.registerTool(
    "list_posts",
    {
      description: "List recent posts from ITI Rojgar Blogger",
      inputSchema: {
        maxResults: z.number().int().min(1).max(100).optional()
      }
    },
    async ({ maxResults }) => {
      const blogId = await getBlogId(env);
      const data = await blogger(
        env,
        `/blogs/${blogId}/posts?maxResults=${maxResults ?? 20}`
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );

  server.registerTool(
    "get_post",
    {
      description: "Read a Blogger post using its post ID",
      inputSchema: { postId: z.string() }
    },
    async ({ postId }) => {
      const blogId = await getBlogId(env);
      const data = await blogger(env, `/blogs/${blogId}/posts/${postId}`);
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );

  server.registerTool(
    "create_draft",
    {
      description: "Create a new Blogger post as a draft",
      inputSchema: {
        title: z.string(),
        content: z.string(),
        labels: z.array(z.string()).optional()
      }
    },
    async ({ title, content, labels }) => {
      const blogId = await getBlogId(env);
      const data = await blogger(
        env,
        `/blogs/${blogId}/posts?isDraft=true`,
        "POST",
        { title, content, labels }
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );

  server.registerTool(
    "publish_post",
    {
      description: "Publish an existing Blogger draft",
      inputSchema: { postId: z.string() }
    },
    async ({ postId }) => {
      const blogId = await getBlogId(env);
      const data = await blogger(
        env,
        `/blogs/${blogId}/posts/${postId}/publish`,
        "POST"
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );

  server.registerTool(
    "update_post",
    {
      description: "Update an existing Blogger post",
      inputSchema: {
        postId: z.string(),
        title: z.string(),
        content: z.string()
      }
    },
    async ({ postId, title, content }) => {
      const blogId = await getBlogId(env);
      const data = await blogger(
        env,
        `/blogs/${blogId}/posts/${postId}`,
        "PUT",
        { title, content }
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );

  server.registerTool(
    "delete_post",
    {
      description: "Permanently delete a Blogger post",
      inputSchema: { postId: z.string() }
    },
    async ({ postId }) => {
      const blogId = await getBlogId(env);
      await blogger(
        env,
        `/blogs/${blogId}/posts/${postId}`,
        "DELETE"
      );
      return {
        content: [{ type: "text", text: "Post deleted successfully." }]
      };
    }
  );

  return server;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    return createMcpHandler(() => createServer(env))(request, env, ctx);
  }
};
            
