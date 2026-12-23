import { parseHeaderBlock } from '../../../src/core/email/normalisation/headers'
import { buildMessage } from '../../../src/core/email/normalisation/message'
import type { BuildMessageInput } from '../../../src/core/email/normalisation/message'
import type { EmailMessage } from '../../../src/core/email/models/email'
import type { AnalysisOptions } from '../../../src/core/analysis/types'

export const NOW = '2025-04-01T12:00:00.000Z'

export const OPTIONS: AnalysisOptions = {
  trustBoundary: { trustedTopHops: 0, trustedHostSuffixes: [], trustedAuthservIds: [] },
  maxUrls: 200,
  now: NOW,
}

export function trusted(authservIds: string[] = ['mx.example.net'], suffixes: string[] = ['example.net'], hops = 0): AnalysisOptions {
  return { ...OPTIONS, trustBoundary: { trustedTopHops: hops, trustedHostSuffixes: suffixes, trustedAuthservIds: authservIds } }
}

export function message(headers: string, extra: Partial<Omit<BuildMessageInput, 'headers' | 'rawHeaders'>> = {}): EmailMessage {
  const block = parseHeaderBlock(headers.replace(/^\n/, ''))
  return buildMessage({ rawHeaders: block.rawHeaders, headers: block.headers, source: { kind: 'paste', format: 'eml' }, ...extra })
}

export function withBody(headers: string, body: { text?: string; html?: string }, extra: Partial<Omit<BuildMessageInput, 'headers' | 'rawHeaders'>> = {}): EmailMessage {
  return message(headers, { body: { ...body, available: true, truncated: false }, ...extra })
}

/** A plausible, consistent message from northwind-bank.example received by mx.example.net. */
export const LEGITIMATE = `
Return-Path: <bounces@northwind-bank.example>
Received: from mail.northwind-bank.example (mail.northwind-bank.example [192.0.2.10])
	by mx.example.net (Postfix) with ESMTPS id 4ABC123
	for <jane.doe@example.net>; Tue, 1 Apr 2025 10:00:05 +0000
Received: from app01.internal.northwind-bank.example (app01.internal.northwind-bank.example [10.0.0.5])
	by mail.northwind-bank.example (Postfix) with ESMTP id 99XYZ; Tue, 1 Apr 2025 10:00:01 +0000
Authentication-Results: mx.example.net;
	spf=pass smtp.mailfrom=bounces@northwind-bank.example;
	dkim=pass header.d=northwind-bank.example header.s=s1;
	dmarc=pass header.from=northwind-bank.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=northwind-bank.example; s=s1; h=from:to:subject:date; bh=YWJj; b=ZGVm
From: Northwind Bank <alerts@northwind-bank.example>
To: Jane Doe <jane.doe@example.net>
Subject: Your statement is ready
Date: Tue, 1 Apr 2025 10:00:00 +0000
Message-ID: <abc123@northwind-bank.example>
MIME-Version: 1.0
Content-Type: text/plain; charset=utf-8
`
