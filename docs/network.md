# Requêtes réseau

Ce document explique comment effectuer des requêtes vers l'API en utilisant le hook `useApi`.

## Utilisation de base

```jsx
import { useApi } from '@cap-rel/smartcommon';

const MyComponent = () => {
    const api = useApi();

    // Your code here
};
```

## Requêtes JSON (usage standard)

Par défaut, toutes les requêtes retournent une réponse JSON parsée automatiquement.

### GET

```jsx
// Simple GET request
const data = await api.get('users');

// GET with query parameters
const data = await api.get('users', {
    searchParams: { role: 'admin', active: true }
});
```

### POST

```jsx
// POST with JSON body
const data = await api.post('users', {
    json: {
        name: 'John Doe',
        email: 'john@example.com'
    }
});
```

### PUT

```jsx
// Update a resource
const data = await api.put('users/123', {
    json: {
        name: 'Jane Doe'
    }
});
```

### PATCH

```jsx
// Partial update
const data = await api.patch('users/123', {
    json: {
        status: 'active'
    }
});
```

### DELETE

```jsx
// Delete a resource
const data = await api.del('users/123');
```

## Requêtes binaires (photos, PDFs, fichiers)

Pour télécharger des fichiers binaires comme des photos ou des PDFs, utilisez l'option `raw: true`. Cela retourne l'objet `Response` de ky au lieu de parser automatiquement en JSON.

### Télécharger une photo

```jsx
// Get raw response
const response = await api.get('photos/123', { raw: true });

// Convert to blob
const blob = await response.blob();

// Create object URL for display
const imageUrl = URL.createObjectURL(blob);

// Use in img tag
<img src={imageUrl} alt="Photo" />

// Don't forget to revoke when done
URL.revokeObjectURL(imageUrl);
```

### Télécharger un PDF

```jsx
// Get raw response
const response = await api.get('documents/456/pdf', { raw: true });

// Convert to blob
const blob = await response.blob();

// Create download link
const url = URL.createObjectURL(blob);
const link = document.createElement('a');
link.href = url;
link.download = 'document.pdf';
link.click();

// Clean up
URL.revokeObjectURL(url);
```

### Télécharger n'importe quel fichier

```jsx
const downloadFile = async (url, filename) => {
    const response = await api.get(url, { raw: true });
    const blob = await response.blob();

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.click();

    URL.revokeObjectURL(objectUrl);
};

// Usage
await downloadFile('files/789', 'report.xlsx');
```

### Uploader un fichier

```jsx
// Upload with FormData
const formData = new FormData();
formData.append('file', fileInput.files[0]);
formData.append('description', 'Profile photo');

const data = await api.post('photos/upload', {
    body: formData
});
```

## Options avancées

### Timeout personnalisé

```jsx
const data = await api.get('slow-endpoint', {
    timeout: 30000 // 30 seconds
});
```

### Headers personnalisés

```jsx
const data = await api.get('endpoint', {
    headers: {
        'X-Custom-Header': 'value'
    }
});
```

### Delay (pour tests)

```jsx
const data = await api.get('endpoint', {
    delay: 2000 // Wait 2 seconds before sending
});
```

## Gestion des erreurs

### Callback d'erreur automatique (global)

Si un callback `onApiError` est configuré dans la config du Provider, toutes les erreurs API sont automatiquement signalées :

- **Erreurs HTTP (4xx, 5xx)** : le message est extrait du body JSON (`error` ou `message`) et passé au callback
- **Erreurs applicatives** : si une réponse HTTP 200 contient un champ `error` dans le body, le callback est aussi appelé

L'erreur est enrichie avec `error.apiMessage` (le message extrait du body) pour les composants qui veulent l'utiliser.

#### Configuration

```jsx
import toast from "react-hot-toast";

const config = {
    api: {
        prefixUrl: API_URL,
        onApiError: (message) => toast.error(message),
    },
};

<Provider config={config}>...</Provider>
```

#### Utilisation

```jsx
// L'erreur est automatiquement signalée via onApiError
try {
    const data = await api.post('items', { json: formData });
    if (data?.id) {
        navigate(`/items/${data.id}`);
    }
} catch (error) {
    // Le callback a déjà été appelé automatiquement
    // error.apiMessage contient le message de l'API si disponible
    console.error('Failed:', error);
}
```

### Option `silent`

Pour supprimer le callback automatique (par exemple si le composant gère ses propres messages d'erreur) :

```jsx
try {
    const data = await api.post('password/change', {
        json: { current_password: oldPwd, new_password: newPwd },
        silent: true  // Pas de callback automatique
    });
} catch (error) {
    // Gestion personnalisée
    if (error?.response?.status === 403) {
        toast.error('Mot de passe actuel incorrect');
    } else {
        toast.error('Erreur lors du changement');
    }
}
```

### Erreurs réseau et circuit breaker

```jsx
try {
    const data = await api.get('users');
} catch (error) {
    if (error.message === 'No internet connection') {
        // Handle offline
    } else if (error.circuitOpen) {
        // Requests are temporarily blocked. When a server error opened the
        // breaker, error.circuitStatus / error.circuitUrl name it (5xx).
    } else {
        // Other errors (callback already called if apiMessage exists)
    }
}
```

## Notes importantes

- Les requêtes `get`, `post`, `put`, `patch`, `del` sont automatiquement authentifiées (utilisent `privateApi`)
- Le refresh token est géré automatiquement en cas d'expiration
- Un circuit breaker bloque les requêtes après une erreur : 5 s après une réponse 5xx ou
  une perte de connexion, 30 s après une session expirée. Une nouvelle connexion le referme
  aussitôt : `login()` et `claimQrPair()` (scan d'un QR code). Une requête bloquée rejette avec
  `error.circuitOpen = true` et, si une erreur serveur l'a ouvert, `error.circuitStatus` et
  `error.circuitUrl`. C'est le cas de la relance automatique d'un GET par ky après un 500 :
  sans ces champs, l'application ne voyait que "Circuit breaker open" et perdait le 500
- L'option `raw: true` renvoie la `Response` brute (binaire, images) : voir `handleResponse` dans
  [context.jsx](../src/lib/hooks/global/useApi/context.jsx)
- Le callback `onApiError` est appelé automatiquement pour les erreurs API (supprimable avec `{ silent: true }`)
