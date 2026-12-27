import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { extractRequestToken } from "@/lib/auth";
import { UnauthorizedError } from "@/lib/errors";
import { resolveUserByToken } from "@/services/authService";
import { registerTwiggyTools } from "./tools";

export async function handleMcpHttpRequest(req: Request): Promise<Response> {
  const token = extractRequestToken(req);
  if (!token) {
    return new Response(
      JSON.stringify({
        error: {
          code: "UNAUTHORIZED",
          message: "Missing Authorization: Bearer <token> header",
        },
      }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          "WWW-Authenticate": 'Bearer realm="twiggy-mcp"',
        },
      }
    );
  }

  let user;
  try {
    user = await resolveUserByToken(token);
  } catch (error) {
    const message =
      error instanceof UnauthorizedError
        ? error.message
        : "Invalid or expired bearer token";
    return new Response(
      JSON.stringify({
        error: { code: "UNAUTHORIZED", message },
      }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          "WWW-Authenticate": 'Bearer realm="twiggy-mcp"',
        },
      }
    );
  }

  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });
  registerTwiggyTools(server, user);

  // Stateless Streamable HTTP transport works cleanly on Next.js App Router & serverless runtimes
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    req.signal.addEventListener(
      "abort",
      () => {
        void server.close();
      },
      { once: true }
    );
  }
}
