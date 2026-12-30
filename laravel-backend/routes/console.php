<?php

use App\Jobs\ExpireUnpaidPaymentsJob;
use Illuminate\Support\Facades\Schedule;

Schedule::job(new ExpireUnpaidPaymentsJob())->everyMinute();
