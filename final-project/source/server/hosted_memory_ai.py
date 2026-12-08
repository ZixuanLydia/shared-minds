"""Vercel HTTPS entry points for Memory Garden's existing generation service.

Only hosted environment variables configure credentials and public origins. This
module never reads the local configuration file or serves application files.
MemoryAI's concurrency/rate controls are per warm process, not a global quota;
the owner must retain their provider-side key spend limit for the public site.
"""
import http.server
import ipaddress
import json
import os
import re
import socket
from urllib.parse import urlsplit

from .memory_ai import AIConfig, AIError, DEFAULT_MODEL, MAX_BODY_BYTES, MemoryAI


def load_hosted_config(environ=None):
    env = os.environ if environ is None else environ
    key = str(env.get('OPENAI_API_KEY', '')).strip()
    model = str(env.get('OPENAI_MODEL', DEFAULT_MODEL)).strip()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:-]{0,99}', model) or model.startswith('sk-'):
        model = DEFAULT_MODEL
    if any(char in key for char in ('\n', '\r')):
        key = ''
    return AIConfig(key, model)


def _https_origin(value):
    """Canonicalize one configured HTTPS origin; never accept paths or wildcards."""
    if not isinstance(value, str) or not value or any(char.isspace() for char in value):
        return None
    try:
        parsed = urlsplit(value)
        if (parsed.scheme != 'https' or parsed.username is not None or parsed.password is not None
                or parsed.path not in ('', '/') or parsed.query or parsed.fragment):
            return None
        host = parsed.hostname or ''
        if not host or host.endswith('.') or '*' in host or host == 'localhost' or host.endswith('.localhost'):
            return None
        try:
            ipaddress.ip_address(host)
            return None
        except ValueError:
            pass
        if len(host) > 253 or not all(re.fullmatch(r'[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?', label)
                                       for label in host.split('.')) or '.' not in host:
            return None
        port = parsed.port
        if port not in (None, 443):
            return None
        return 'https://' + host.lower()
    except (ValueError, UnicodeError):
        return None


def allowed_origins(environ=None):
    env = os.environ if environ is None else environ
    origins = set()
    for name in ('VERCEL_URL', 'VERCEL_PROJECT_PRODUCTION_URL'):
        raw = env.get(name, '')
        if isinstance(raw, str) and raw:
            origin = _https_origin(raw if '://' in raw else 'https://' + raw)
            if origin:
                origins.add(origin)
    explicit = env.get('MEMORY_ALLOWED_ORIGINS', '')
    if isinstance(explicit, str):
        for raw in re.split(r'[\s,]+', explicit.strip()):
            origin = _https_origin(raw)
            if origin:
                origins.add(origin)
    return frozenset(origins)


_SERVICE = MemoryAI(config_loader=load_hosted_config)


class HostedMemoryAIHandler(http.server.BaseHTTPRequestHandler):
    task = None
    service = _SERVICE
    environ = None

    def _request_origin(self, require_origin=False):
        env = os.environ if self.environ is None else self.environ
        configured = allowed_origins(env)
        if not configured:
            raise AIError('host_not_configured', 'AI is not available at this address yet.', 503)
        hosts = self.headers.get_all('Host', [])
        if len(hosts) != 1 or any(char in hosts[0] for char in '/\\@?#,'):
            raise AIError('forbidden', 'Open this action from the garden website.', 403)
        origin = _https_origin('https://' + hosts[0])
        if origin not in configured:
            raise AIError('forbidden', 'Open this action from the garden website.', 403)
        origins = self.headers.get_all('Origin', [])
        if len(origins) > 1 or require_origin and not origins:
            raise AIError('forbidden', 'Open this action from the garden website.', 403)
        if origins:
            raw = origins[0]
            if raw != origin:
                raise AIError('forbidden', 'Open this action from the garden website.', 403)
        if self.headers.get('Sec-Fetch-Site') not in (None, 'same-origin', 'none'):
            raise AIError('forbidden', 'Open this action from the garden website.', 403)
        return origin

    def _json(self, status, value, allow=None):
        raw = json.dumps(value, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store, max-age=0')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if allow:
            self.send_header('Allow', allow)
        self.end_headers()
        if self.command != 'HEAD':
            try:
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def _error(self, error):
        message = error.message
        if error.code == 'authentication':
            message = 'AI could not connect. Check the API key in the website server settings.'
        self._json(error.status, {'error': {'code': error.code, 'message': message}})

    def _route(self):
        if self.task not in ('title', 'fusion', 'status'):
            raise AIError('not_found', 'This action is unavailable.', 404)
        if urlsplit(self.path).path.rstrip('/') != '/api/ai/' + self.task:
            raise AIError('not_found', 'This action is unavailable.', 404)

    def _read_body(self):
        if self.headers.get_content_type() != 'application/json':
            raise AIError('invalid_request', 'Send memory text as JSON.', 415)
        lengths = self.headers.get_all('Content-Length', [])
        if len(lengths) != 1 or not lengths[0].isdigit() or self.headers.get('Transfer-Encoding'):
            raise AIError('invalid_request', 'A valid request length is required.', 400)
        length = int(lengths[0])
        if not 0 < length <= MAX_BODY_BYTES:
            raise AIError('request_too_large', 'This memory request is too large.', 413)
        raw = self.rfile.read(length)
        if len(raw) != length:
            raise AIError('invalid_request', 'The memory request was incomplete.', 400)
        try:
            return json.loads(raw)
        except (UnicodeError, ValueError):
            raise AIError('invalid_request', 'The memory request could not be read.', 400) from None

    def _handle(self):
        try:
            self._route()
            self._request_origin(require_origin=self.command == 'POST')
            if self.task == 'status':
                if self.command not in ('GET', 'HEAD'):
                    return self._json(405, {'error': {'code': 'method_not_allowed', 'message': 'Use GET for connection status.'}}, 'GET, HEAD')
                return self._json(200, self.service.status())
            if self.command != 'POST':
                return self._json(405, {'error': {'code': 'method_not_allowed', 'message': 'Submit this memory from the garden.'}}, 'POST')
            self._json(200, self.service.generate(self.task, self._read_body()))
        except AIError as error:
            self._error(error)
        except (TimeoutError, socket.timeout):
            self._error(AIError('timeout', 'The request took too long. Please try again.', 408))
        except Exception:
            # Do not print exception messages, provider bodies, request text or
            # configuration: generation data can be personal and keys private.
            self._error(AIError('unavailable', 'AI is temporarily unavailable. Please try again.', 503))

    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = _handle

    def do_OPTIONS(self):
        self._error(AIError('forbidden', 'Use this action from the garden website.', 403))

    def log_message(self, format, *args):
        pass


def create_hosted_handler(task, service=None, environ=None):
    """Bind a route or an isolated test service without changing global state."""
    return type('handler', (HostedMemoryAIHandler,), {
        'task': task, 'service': service if service is not None else _SERVICE, 'environ': environ,
    })
