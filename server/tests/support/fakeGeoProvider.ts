import {
    GeoProviderError,
    type CepInfo,
    type DrivingRoute,
    type GeoPoint,
    type GeoProvider,
    type PlaceSuggestion,
} from '../../src/services/GeoProvider.js'

// Serviço de mapas falso: responde o que o teste configurou e guarda as chamadas
export class FakeGeoProvider implements GeoProvider {
    readonly ceps = new Map<string, CepInfo>()
    suggestions: PlaceSuggestion[] = []
    // null: "não há caminho"; undefined: uma linha reta entre os pontos
    nextRoute: DrivingRoute | null | undefined = undefined
    // a próxima chamada falha como se o serviço estivesse fora do ar
    failNext = false

    readonly cepCalls: string[] = []
    readonly searchCalls: { query: string; near: GeoPoint | null }[] = []
    readonly routeCalls: { from: GeoPoint; to: GeoPoint }[] = []

    async lookupCep(zip: string): Promise<CepInfo | null> {
        this.cepCalls.push(zip)
        this.maybeFail()
        return this.ceps.get(zip) ?? null
    }

    async search(query: string, near: GeoPoint | null): Promise<PlaceSuggestion[]> {
        this.searchCalls.push({ query, near })
        this.maybeFail()
        return this.suggestions
    }

    async route(from: GeoPoint, to: GeoPoint): Promise<DrivingRoute | null> {
        this.routeCalls.push({ from, to })
        this.maybeFail()
        if (this.nextRoute !== undefined) return this.nextRoute
        return {
            distanceMeters: 1500,
            durationSeconds: 240,
            path: [
                [from.lat, from.lng],
                [to.lat, to.lng],
            ],
        }
    }

    private maybeFail(): void {
        if (!this.failNext) return
        this.failNext = false
        throw new GeoProviderError('fora do ar (teste)')
    }
}
