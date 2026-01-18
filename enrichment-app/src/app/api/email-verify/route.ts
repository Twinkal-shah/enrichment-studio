import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    try {
        const { apiKey, email } = await request.json();

        if (!apiKey || !email) {
            return NextResponse.json(
                { error: 'Missing apiKey or email' },
                { status: 400 }
            );
        }

        const response = await fetch('https://server.mailsfinder.com/api/access-key/email/verifyEmail', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({ email })
        });

        const responseText = await response.text();

        if (!response.ok) {
            console.error('Mailsfinder verify API error:', responseText);
            return NextResponse.json(
                { error: 'Mailsfinder API error', details: responseText },
                { status: response.status }
            );
        }

        const result = JSON.parse(responseText);
        const data = result.data || result;

        return NextResponse.json({
            status: data.status || null,
            esp: data.esp || null
        });
    } catch (error) {
        console.error('Email verify route error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
