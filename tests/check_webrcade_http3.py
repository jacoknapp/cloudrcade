"""Exercise real QUIC streams against the image smoke test's synthetic app."""
import asyncio
import json
import sys

from aioquic.asyncio import QuicConnectionProtocol, connect
from aioquic.h3.connection import H3Connection
from aioquic.h3.events import DataReceived, HeadersReceived
from aioquic.quic.configuration import QuicConfiguration


class Client(QuicConnectionProtocol):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.http = H3Connection(self._quic)
        self.responses = {}

    def quic_event_received(self, event):
        for message in self.http.handle_event(event):
            if isinstance(message, (HeadersReceived, DataReceived)):
                events, done = self.responses[message.stream_id]
                events.append(message)
                if message.stream_ended:
                    done.set_result(events)

    async def request(self, authority, path, headers=(), method=b'GET'):
        stream_id = self._quic.get_next_available_stream_id()
        done = asyncio.get_running_loop().create_future()
        self.responses[stream_id] = ([], done)
        self.http.send_headers(stream_id, [
            (b':method', method), (b':scheme', b'https'), (b':authority', authority),
            (b':path', path), *headers,
        ], end_stream=True)
        self.transmit()
        events = await done
        del self.responses[stream_id]
        headers = dict(events[0].headers)
        body = b''.join(event.data for event in events if isinstance(event, DataReceived))
        return headers, body


async def verify(port, cert):
    config = QuicConfiguration(alpn_protocols=['h3'], server_name='localhost', cafile=cert)
    authority = f'localhost:{port}'.encode()
    async with connect('127.0.0.1', port, configuration=config, create_protocol=Client) as client:
        status_path = b'/cloud-saves/api.php?action=status'
        php, rom, page, redirect, protected = await asyncio.gather(
            client.request(authority, status_path),
            client.request(authority, b'/content/nes/roms/first.nes', [(b'range', b'bytes=0-3')]),
            client.request(authority, b'/play/'),
            client.request(authority, b'/play'),
            client.request(authority, b'/content/3DS/bios/aes_keys.txt'),
        )
        php_headers, php_body = php
        assert php_headers[b':status'] == b'200', php_headers
        assert b'no-store' in php_headers[b'cache-control']
        status = json.loads(php_body)
        assert status['config']['appName'] == 'Release Test Arcade'
        cookie = php_headers[b'set-cookie'].split(b';', 1)[0]
        response, body = await client.request(authority, status_path, [(b'cookie', cookie)])
        assert response[b':status'] == b'200' and json.loads(body)['csrf'] == status['csrf']
        for origin, expected in [(b'https://foreign.example', b'403'), (b'https://arcade.example', b'200')]:
            response, _ = await client.request(authority, b'/cloud-saves/api.php?action=cancel', [
                (b'cookie', cookie), (b'x-csrf-token', status['csrf'].encode()), (b'origin', origin),
            ], method=b'POST')
            assert response[b':status'] == expected, response
        rom_headers, rom_body = rom
        assert rom_headers[b':status'] == b'206' and rom_body == b'NES\x1a', rom_headers
        assert rom_headers[b'content-range'].startswith(b'bytes 0-3/')
        assert page[0][b':status'] == b'200'
        assert page[0][b'cross-origin-opener-policy'] == b'same-origin'
        assert page[0][b'cross-origin-embedder-policy'] == b'require-corp'
        assert redirect[0][b'location'] == b'https://' + authority + b'/play/', redirect[0]
        assert protected[0][b':status'] == b'403', protected[0]
    print('PASS trusted HTTP/3, concurrent PHP and ROM range streams, session/origin checks and isolation')


async def main():
    await asyncio.wait_for(verify(int(sys.argv[1]), sys.argv[2]), 40)


if __name__ == '__main__':
    asyncio.run(main())
