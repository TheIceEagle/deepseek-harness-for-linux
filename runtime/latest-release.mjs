// Print the version of this app's newest release. GitHub answers the "latest"
// address with a redirect to it, so this needs no account and downloads nothing.
const response = await fetch(process.env.HARNESS_TEST_RELEASES_URL || process.argv[2], {
  method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10000),
});
const version = /\/releases\/tag\/v([^/]+)$/.exec(response.headers.get('location') ?? '')?.[1];
if (version) console.log(version);
