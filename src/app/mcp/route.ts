import { handleMcpHttpRequest } from "@/mcp/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handleMcpHttpRequest(req);
}

export async function GET(req: Request) {
  return handleMcpHttpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpHttpRequest(req);
}
