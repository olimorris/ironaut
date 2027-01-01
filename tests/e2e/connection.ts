import { once } from 'node:events';
import {
	createServer,
	request as sendRequest,
	type IncomingMessage,
	type Server,
	type ServerResponse
} from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { buffer } from 'node:stream/consumers';

export interface ForwardedRequest {
	method: string;
	path: string;
	body: string;
}

/**
 * What's between a phone and the app, so that tests can break it. Chrome's own offline mode doesn't
 * reach the service worker, which sends most of the requests.
 */
export class Connection {
	/** Every request that reached the app, including those whose reply was lost. */
	readonly requests: ForwardedRequest[] = [];
	private isDown = false;
	private appPort = 0;
	private sockets = new Set<Socket>();
	private repliesToLose: { method: string; path: string | RegExp; onLost: () => void }[] = [];
	private repliesToHold: { method: string; path: string; onHeld: () => Promise<void> }[] = [];
	private proxy: Server;

	private constructor() {
		this.proxy = createServer((incoming, reply) => {
			// The phone can leave at any time, and then there's nobody to answer.
			this.forward(incoming, reply).catch(() => reply.destroy());
		});
		this.proxy.on('connection', (socket) => {
			if (this.isDown) {
				socket.destroy();
				return;
			}
			this.sockets.add(socket);
			socket.on('close', () => this.sockets.delete(socket));
		});
	}

	static async open() {
		const connection = new Connection();
		connection.proxy.listen(0);
		await once(connection.proxy, 'listening');
		return connection;
	}

	/** The address that people open. It stays the same while the connection is down. */
	get origin() {
		return `http://localhost:${(this.proxy.address() as AddressInfo).port}`;
	}

	forwardTo(appPort: number) {
		this.appPort = appPort;
	}

	goDown() {
		this.isDown = true;
		for (const socket of this.sockets) socket.destroy();
	}

	comeBack() {
		this.isDown = false;
	}

	/**
	 * The app gets the next request like this and answers it, but the phone never hears back. Resolves
	 * once that has happened.
	 */
	loseNextReply(method: string, path: string | RegExp) {
		return new Promise<void>((onLost) => this.repliesToLose.push({ method, path, onLost }));
	}

	/**
	 * The app gets the next request like this and answers it, but the phone only hears back once the
	 * test releases the reply. Resolves, with what releases it, once the app has answered.
	 */
	holdNextReply(method: string, path: string) {
		return new Promise<() => void>((giveRelease) => {
			const onHeld = () => new Promise<void>((release) => giveRelease(release));
			this.repliesToHold.push({ method, path, onHeld });
		});
	}

	close() {
		this.goDown();
		this.proxy.close();
	}

	private async forward(incoming: IncomingMessage, reply: ServerResponse) {
		const { method = 'GET', url: path = '/', headers } = incoming;
		const body = await buffer(incoming);
		this.requests.push({ method, path, body: body.toString() });

		const onwards = sendRequest({ port: this.appPort, method, path, headers });
		onwards.end(body);
		const [answer] = (await once(onwards, 'response')) as [IncomingMessage];
		const answerBody = await buffer(answer);

		const index = this.repliesToLose.findIndex(
			(lost) =>
				lost.method === method &&
				(typeof lost.path === 'string' ? lost.path === path : lost.path.test(path))
		);
		if (index >= 0) {
			const [{ onLost }] = this.repliesToLose.splice(index, 1);
			reply.destroy();
			onLost();
			return;
		}
		const held = this.repliesToHold.findIndex(
			(held) => held.method === method && held.path === path
		);
		if (held >= 0) {
			const [{ onHeld }] = this.repliesToHold.splice(held, 1);
			await onHeld();
		}
		// Chrome sends a request again by itself if a connection it's reusing closes. Without reuse, only
		// the app's own code sends anything twice.
		reply.writeHead(answer.statusCode!, { ...answer.headers, connection: 'close' });
		reply.end(answerBody);
	}
}
