import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    try {
        const { apiKey, firstName, lastName, domain } = await request.json();

        if (!apiKey || !firstName || !lastName || !domain) {
            return NextResponse.json(
                { error: 'Missing required fields' },
                { status: 400 }
            );
        }

        const response = await fetch('https://server.mailsfinder.com/api/access-key/email/findEmail', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                first_name: firstName,
                last_name: lastName,
                domain: domain
            })
        });

        const responseText = await response.text();

        if (!response.ok) {
            console.error('Mailsfinder API error:', responseText);
            return NextResponse.json(
                { error: 'Mailsfinder API error', details: responseText },
                { status: response.status }
            );
        }

        const result = JSON.parse(responseText);
        const data = result.data || result;

        return NextResponse.json({
            email: data.email || null,
            confidence: data.confidence || null
        });
    } catch (error) {
        console.error('Email find route error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
