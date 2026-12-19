// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

// The user's own instructions around the issue, as an AgentRQ trigger has.
// Both the backend and the dialog read this file, so it imports nothing.

// PAYLOAD marks where the issue goes in the instructions. It is the same
// placeholder a trigger uses, so a trigger's instructions paste in unchanged.
export const PAYLOAD = '{{EVENT_PAYLOAD}}';

// MAX_INSTRUCTIONS is the most characters the instructions may hold.
export const MAX_INSTRUCTIONS = 10000;
