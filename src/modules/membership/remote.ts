import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import { parseMembership, parsePolicy, type ConsentRequest } from './model.ts';

export class RejoinCooldownError extends Error {
  readonly availableAt: string;
  constructor(availableAt: string) {
    super('rejoin_cooldown');
    this.availableAt = availableAt;
  }
}

export function createMembershipRemote(client: Pick<SupabaseClient, 'rpc'>,
  functions?: SupabaseClient['functions']) {
  return {
    async policy() {
      const { data, error } = await client.rpc('get_membership_policy');
      // Older deployed servers remain usable; a missing S1 RPC is not consent.
      if (error?.code === 'PGRST202' || error?.code === '42883') return null;
      if (error) throw error;
      return parsePolicy(data);
    },
    async membership(owner: string) {
      const { data, error } = await client.rpc('get_membership', { p_owner: owner });
      if (error) throw error;
      return parseMembership(data, owner);
    },
    async verifySignupIdentity(owner: string) {
      if (!functions) throw new Error('Signup identity check unavailable');
      const { data, error } = await functions.invoke('usage', { body: { action: 'signup_identity' }, timeout: 15000 });
      if (error instanceof FunctionsHttpError && error.context.status === 409) {
        const body = await error.context.json();
        if (body.error === 'rejoin_cooldown' && typeof body.availableAt === 'string' && Number.isFinite(Date.parse(body.availableAt))) {
          throw new RejoinCooldownError(body.availableAt);
        }
      }
      if (error) throw error;
      if (data?.owner !== owner) throw new Error('Signup identity mismatch');
    },
    async accept(request: ConsentRequest) {
      const { data, error } = await client.rpc('accept_membership', {
        p_owner: request.owner, p_policy_id: request.policyId, p_terms: request.terms,
        p_privacy: request.privacy, p_request_id: request.requestId, p_age_confirmed: request.ageConfirmed,
      });
      if (error) throw error;
      const result = parseMembership(data, request.owner);
      if (!result) throw new Error('Missing membership receipt');
      return result;
    },
  };
}
type Remote = ReturnType<typeof createMembershipRemote>;
export type MembershipRemote = Omit<Remote, 'verifySignupIdentity'> & Partial<Pick<Remote, 'verifySignupIdentity'>>;
