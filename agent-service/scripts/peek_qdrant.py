"""Look inside the Qdrant database: collections, counts, and actual points."""
from qdrant_client import QdrantClient

client = QdrantClient(path="./qdrant_data")

print("=== collections ===")
for c in client.get_collections().collections:
    info = client.get_collection(c.name)
    print(f"{c.name}: {info.points_count} points, vectors of size {info.config.params.vectors.size}")

print("\n=== three example points from 'papers' ===")
points, _ = client.scroll(collection_name="papers", limit=3, with_payload=True, with_vectors=True)
for p in points:
    print(f"\nID: {p.id}")
    print(f"  vector: [{p.vector[0]:.4f}, {p.vector[1]:.4f}, {p.vector[2]:.4f}, ... {len(p.vector)} numbers total]")
    for key, value in p.payload.items():
        text = str(value)
        print(f"  {key}: {text[:100]}{'…' if len(text) > 100 else ''}")