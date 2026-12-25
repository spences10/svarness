import * as v from 'valibot';

const oauth_id = v.pipe(v.string(), v.nonEmpty());
const oauth_text = v.optional(v.string());
const oauth_list = v.optional(v.array(v.string()));
const oauth_time = v.optional(v.pipe(v.number(), v.finite()));

const oauth_url = v.pipe(
	v.string(),
	v.check((value) => {
		const url = URL.parse(value);

		return url?.protocol === 'http:' || url?.protocol === 'https:';
	}),
);

export const oauth_client = v.looseObject({
	client_id: oauth_id,
	client_secret: oauth_text,
	client_id_issued_at: oauth_time,
	client_secret_expires_at: oauth_time,
	redirect_uris: oauth_list,
	token_endpoint_auth_method: oauth_text,
	grant_types: oauth_list,
	response_types: oauth_list,
	application_type: oauth_text,
	client_name: oauth_text,
	client_uri: oauth_text,
	logo_uri: oauth_text,
	scope: oauth_text,
	contacts: oauth_list,
	tos_uri: oauth_text,
	policy_uri: oauth_text,
	jwks_uri: oauth_text,
	software_id: oauth_text,
	software_version: oauth_text,
	software_statement: oauth_text,
});

export const authorization_metadata = v.looseObject({
	issuer: oauth_url,
	authorization_endpoint: oauth_url,
	token_endpoint: oauth_url,
	registration_endpoint: v.optional(oauth_url),
	scopes_supported: oauth_list,
	response_types_supported: v.array(v.string()),
	grant_types_supported: oauth_list,
	token_endpoint_auth_methods_supported: oauth_list,
	code_challenge_methods_supported: oauth_list,
	client_id_metadata_document_supported: v.optional(v.boolean()),
	authorization_response_iss_parameter_supported: v.optional(
		v.boolean(),
	),
});

export const resource_metadata = v.looseObject({
	resource: oauth_url,
	authorization_servers: v.optional(v.array(oauth_url)),
	scopes_supported: oauth_list,
});

const oauth_discovery = v.looseObject({
	authorizationServerUrl: oauth_url,
	authorizationServerMetadata: v.optional(authorization_metadata),
	resourceMetadata: v.optional(resource_metadata),
	resourceMetadataUrl: v.optional(oauth_url),
});

export const oauth_tokens = v.looseObject({
	access_token: oauth_id,
	token_type: oauth_id,
	expires_in: oauth_time,
	scope: oauth_text,
	refresh_token: oauth_text,
	id_token: oauth_text,
});

export const oauth_state_schema = v.looseObject({
	serverUrl: oauth_url,
	clientInformation: v.optional(oauth_client),
	tokens: v.optional(oauth_tokens),
	tokensExpireAt: oauth_time,
	codeVerifier: oauth_text,
	oauthState: oauth_text,
	discovery: v.optional(oauth_discovery),
});
