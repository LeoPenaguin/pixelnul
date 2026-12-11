<!-- One button per sign-in service. Links: the provider's page opens in this tab, then comes back to this page. -->
<script lang="ts">
  import { Button } from '../ui/button'
  import { PROVIDERS } from './providers'

  type Props = { providers: string[] } // in the order the server gives
  const { providers }: Props = $props()

  const next = encodeURIComponent(location.pathname + location.search)
</script>

<div class="flex flex-col gap-2">
  {#each providers as name (name)}
    {@const provider = PROVIDERS[name]}
    {#if provider}
      <Button href={`/api/auth/${name}/login?next=${next}`} size="lg">
        <provider.Icon aria-hidden="true" style={`color: ${provider.color}`} />{`Continuer avec ${provider.label}`}
      </Button>
    {/if}
  {/each}
</div>
