import { AgentCard } from "@a2a-js/sdk";
import { A2A_PROTOCOL_VERSION } from "@a2a-js/sdk";

/**
 * Fills in A2A v1.0 defaults (`protocolVersion`, `supportedInterfaces`,
 * `preferredTransport`) for a card the user supplied with the minimum
 * descriptive fields. The returned card is a shallow copy; callers may freeze
 * it for safety.
 *
 * @param endpoint Absolute URL of the JSON-RPC task endpoint
 *                 (e.g. `https://agent.acme.com/a2a`).
 */
export function finalizeAgentCard(
  partial: Partial<AgentCard> & Pick<AgentCard, "name" | "description" | "version">,
  endpoint: string,
): AgentCard {
  const supportedInterfaces =
    partial.supportedInterfaces && partial.supportedInterfaces.length > 0
      ? partial.supportedInterfaces
      : [
          {
            url: endpoint,
            protocolBinding: "JSONRPC",
            protocolVersion: A2A_PROTOCOL_VERSION,
          },
        ];

  return {
    ...AgentCard.fromJSON({}),
    defaultInputModes: ["text/plain", "application/json"],
    defaultOutputModes: ["text/plain", "application/json"],
    skills: [],
    ...partial,
    capabilities: { extensions: [], ...partial.capabilities, streaming: false, pushNotifications: false, extendedAgentCard: false },
    supportedInterfaces: supportedInterfaces.map(iface => ({ tenant: "", ...iface })),
  };
}
