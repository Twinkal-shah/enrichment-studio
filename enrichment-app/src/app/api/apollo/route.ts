import { NextRequest, NextResponse } from 'next/server';

// Apollo.io People Enrichment API
export async function POST(request: NextRequest) {
    try {
        const { apiKey, firstName, lastName, domain, organizationName } = await request.json();

        if (!apiKey) {
            return NextResponse.json({ error: 'Apollo API key is required' }, { status: 400 });
        }

        // Apollo People Match endpoint
        const response = await fetch('https://api.apollo.io/v1/people/match', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Cache-Control': 'no-cache',
            },
            body: JSON.stringify({
                api_key: apiKey,
                first_name: firstName || undefined,
                last_name: lastName || undefined,
                organization_name: organizationName || undefined,
                domain: domain || undefined,
            }),
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error('Apollo API error:', errorText);
            return NextResponse.json(
                { error: `Apollo API error: ${response.status}` },
                { status: response.status }
            );
        }

        const data = await response.json();

        // Extract relevant person data
        const person = data.person || {};
        return NextResponse.json({
            success: true,
            person: {
                firstName: person.first_name || null,
                lastName: person.last_name || null,
                email: person.email || null,
                emailStatus: person.email_status || null,
                linkedinUrl: person.linkedin_url || null,
                title: person.title || null,
                phone: person.phone_numbers?.[0]?.sanitized_number || null,
                city: person.city || null,
                state: person.state || null,
                country: person.country || null,
                organization: person.organization?.name || null,
                organizationWebsite: person.organization?.website_url || null,
            }
        });
    } catch (error) {
        console.error('Apollo API error:', error);
        return NextResponse.json(
            { error: 'Failed to enrich with Apollo' },
            { status: 500 }
        );
    }
}
