"""Bound disease work independently of FastAPI's shared thread pool."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore


class DiseaseWorker:
    def __init__(self, workers):
        self._slots = BoundedSemaphore(workers)
        self._executor = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="disease")

    def admit(self):
        if self._slots.acquire(blocking=False):
            return DiseaseJob(self._executor, self._slots)
        return None

    async def close(self):
        await asyncio.to_thread(self._executor.shutdown)


class DiseaseJob:
    def __init__(self, executor, slots):
        self._executor = executor
        self._slots = slots
        self._future = None

    async def run(self, function, *args):
        self._future = self._executor.submit(function, *args)
        return await asyncio.wrap_future(self._future)

    def release(self):
        if self._future is None:
            self._slots.release()
        else:
            # A cancelled HTTP task cannot interrupt a running thread.
            # A concurrent future fires this only once its worker is done.
            self._future.add_done_callback(self._release_after_work)

    def _release_after_work(self, _future):
        self._slots.release()
