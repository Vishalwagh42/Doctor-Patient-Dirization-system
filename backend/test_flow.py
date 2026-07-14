import asyncio
from motor.motor_asyncio import AsyncIOMotorClient

async def test():
    client = AsyncIOMotorClient("mongodb://localhost:27017/")
    db = client.doctor_dirization
    
    # Check users
    print("Users:")
    async for u in db.users.find():
        print(f" - {u.get('email')} ({u.get('role')}): patientId={u.get('patientId')}")
        
    # Check patients
    print("\nPatients:")
    async for p in db.patients.find():
        print(f" - {p.get('email')} -> {p.get('patientId')}, queueTime={p.get('queueTime')}")
        
    # Check sessions
    print("\nConversations:")
    async for c in db.conversations.find():
        print(f" - {c.get('_id')}: patientId={c.get('patientId')}, doctorName={c.get('doctorName')}")

if __name__ == "__main__":
    asyncio.run(test())
